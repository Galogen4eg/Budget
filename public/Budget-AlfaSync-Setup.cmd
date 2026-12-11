@echo off
setlocal DisableDelayedExpansion
set "BUDGET_ALFA_SETUP=%~f0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $source=[IO.File]::ReadAllText($env:BUDGET_ALFA_SETUP); $marker='### BUDGET_AGENT_PAYLOAD ###'; $lines=[regex]::Split($source,'\r?\n'); $i=[Array]::IndexOf($lines,$marker); if($i -lt 0 -or $i -ge ($lines.Length-1)){throw 'Installer payload missing'}; $temp=Join-Path ([IO.Path]::GetTempPath()) ('Budget-AlfaSync-'+[Guid]::NewGuid().ToString('N')+'.ps1'); try{[IO.File]::WriteAllText($temp,($lines[($i+1)..($lines.Length-1)] -join [Environment]::NewLine),(New-Object System.Text.UTF8Encoding($true))); & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $temp -Install; if($LASTEXITCODE -ne 0){throw ('Installation failed: '+$LASTEXITCODE)}}finally{Remove-Item -LiteralPath $temp -Force -ErrorAction SilentlyContinue}"
set "BUDGET_SETUP_EXIT=%ERRORLEVEL%"
if not "%BUDGET_SETUP_EXIT%"=="0" echo Setup failed. Existing daily task was not intentionally modified.
pause
exit /b %BUDGET_SETUP_EXIT%
### BUDGET_AGENT_PAYLOAD ###
# Windows PowerShell 5.1. Runs only the existing AlfaSync-Daily task.
[CmdletBinding()]
param([switch]$Install,[switch]$Run,[switch]$Uninstall)
$ErrorActionPreference='Stop'
$Root=Join-Path $env:LOCALAPPDATA 'Budget-AlfaSync-Bridge'
$TokenFile=Join-Path $Root 'token.dpapi'
$Outbox=Join-Path $Root 'result.json'
$AgentPath=Join-Path $Root 'AlfaSyncAgent.ps1'
$Daily='AlfaSync-Daily'
$Bridge='Budget-AlfaSync-Bridge'
$Endpoint='https://budget-omega-jade.vercel.app/api/alfa-sync'
$ExpectedScript=Join-Path $env:USERPROFILE 'AlfaSync-Test\run-alfa-full.ps1'
$LogDir=Join-Path $env:USERPROFILE 'AlfaSync-Test\logs'
$Sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$Utf8=New-Object System.Text.UTF8Encoding($false)
$KnownErrors=@('REVIEW_WRITE_UNVERIFIED','WRITE_UNVERIFIED','REVIEW_TIMEOUT','PARSE_ROWS','DIRECTION','READ_ERROR','EMPTY_STATEMENT','ERR_CONNECTION_TIMED_OUT')
function Epoch([datetime]$Time) { return ([DateTimeOffset]$Time).ToUnixTimeMilliseconds() }
function Get-LogEvidence([datetime]$LastRun) {
 $e=@{success=$false;importing=$false;code='LOG_UNVERIFIED'}
 if($LastRun.Year -lt 2000 -or !(Test-Path -LiteralPath $LogDir -PathType Container)){return $e}
 try {
  $log=Get-ChildItem -LiteralPath $LogDir -File -Filter 'alfa-full-*.log' |
   Where-Object { $_.CreationTime -ge $LastRun.AddSeconds(-3) -and $_.LastWriteTime -ge $LastRun } |
   Sort-Object CreationTime -Descending | Select-Object -First 1
  if(!$log){return $e}
  $tail=(Get-Content -LiteralPath $log.FullName -Tail 250) -join "\n"
  $e.importing=$tail -match '\u042d\u0442\u0430\u043f\s+2\b'
  foreach($code in $KnownErrors){if($tail -match ('\b'+[regex]::Escape($code)+'\b')){$e.code=$code}}
  # Never infer successful import from scheduler exit alone. Both explicit
  # completion markers must be observed in a fresh log, with no known error.
  $e.success=($e.code -eq 'LOG_UNVERIFIED' -and $tail -match '\u042d\u0442\u0430\u043f\s+2\s+\u0443\u0441\u043f\u0435\u0448\u043d\u043e\s+\u0437\u0430\u0432\u0435\u0440\u0448[\u0451\u0435]\u043d' -and $tail -match 'AlfaSync:\s*\u0443\u0441\u043f\u0435\u0448\u043d\u043e')
  if($e.success){$e.code='OK'}
 }catch{}
 return $e
}
function Get-Observation {
 try{$task=Get-ScheduledTask -TaskName $Daily -TaskPath '\' -ErrorAction Stop}catch{return @{state='missing'}}
 try{
  if($task.State -eq 'Disabled'){return @{state='disabled'}}
  if(@($task.Actions).Count -ne 1 -or $task.Settings.MultipleInstances.ToString() -ne 'IgnoreNew'){return @{state='unsafe'}}
  $action=$task.Actions[0]
  $exe=[IO.Path]::GetFileName([string]$action.Execute)
  $prefix='-NoProfile -ExecutionPolicy Bypass -File "'+$ExpectedScript+'" -Mode Full -Commit -BudgetUrl '
  $validArgs=@(($prefix+'"https://budget-omega-jade.vercel.app/"'),($prefix+'https://budget-omega-jade.vercel.app/'))
  if($exe -ine 'powershell.exe' -or ([string]$action.Arguments).Trim() -notin $validArgs -or !(Test-Path -LiteralPath $ExpectedScript -PathType Leaf)){return @{state='unsafe'}}
  $principal=[string]$task.Principal.UserId
  $taskSid=if($principal -match '^S-1-'){ $principal }else{ (New-Object Security.Principal.NTAccount($principal)).Translate([Security.Principal.SecurityIdentifier]).Value }
  if($taskSid -ne $Sid){return @{state='unsafe'}}
  $info=Get-ScheduledTaskInfo -TaskName $Daily -TaskPath '\'
  $state=if($task.State -eq 'Running'){'running'}elseif($task.State -eq 'Ready'){'ready'}else{'unavailable'}
  $obs=@{state=$state}
  if($info.LastRunTime.Year -ge 2000){
   $obs.lastRun=Epoch $info.LastRunTime
   $obs.result=[long]$info.LastTaskResult -band 4294967295L
   if($state -eq 'ready'){
    $log=Get-LogEvidence $info.LastRunTime
    if($obs.result -eq 0 -and $log.success){$obs.outcome='verified';$obs.code='OK'}
    elseif($obs.result -ne 0 -or $log.code -in $KnownErrors){$obs.outcome='failed';$obs.code=if($log.code -in $KnownErrors){$log.code}else{'TASK_EXIT'}}
    else{$obs.outcome='unverified';$obs.code='LOG_UNVERIFIED'}
   }
  }
  return $obs
 }catch{return @{state='unavailable'}}
}
function Send-Report($Body){
 Invoke-RestMethod -Uri $Endpoint -Method Post -Headers @{Authorization=('AlfaAgent '+$script:Token)} -ContentType 'application/json' -Body ($Body|ConvertTo-Json -Depth 6 -Compress) -TimeoutSec 15
}
function Flush-Outbox {
 if(!(Test-Path -LiteralPath $Outbox)){return $true}
 try{
  $body=Get-Content -LiteralPath $Outbox -Raw -Encoding UTF8|ConvertFrom-Json
  $null=Send-Report $body
  Remove-Item -LiteralPath $Outbox -Force
  return $true
 }catch{
  $status=0;try{$status=[int]$_.Exception.Response.StatusCode}catch{}
  if($status -eq 409){Remove-Item -LiteralPath $Outbox -Force;return $true}
  if($status -eq 401){throw 'Pairing revoked. Re-pair on the trusted PC.'}
  return $false
 }
}
function Save-Result($Id,$Obs,$Outcome,$Code){
 $body=@{action='finish';id=$Id;task=$Obs;outcome=$Outcome;code=$Code}
 $tmp=$Outbox+'.tmp'
 [IO.File]::WriteAllText($tmp,($body|ConvertTo-Json -Depth 6 -Compress),$Utf8)
 Move-Item -LiteralPath $tmp -Destination $Outbox -Force
 $null=Flush-Outbox
}
function Run-Claim([string]$Id){
 $before=Get-Observation
 if($before.state -ne 'ready'){
  $code=switch($before.state){'running'{'ALREADY_RUNNING'} 'missing'{'TASK_MISSING'} 'unsafe'{'TASK_UNSAFE'} 'disabled'{'TASK_DISABLED'} default{'START_UNVERIFIED'}}
  Save-Result $Id $before 'unverified' $code;return
 }
 $baseline=[long]$before.lastRun
 try{
  # Never execute commands, paths or arguments from the response.
  Start-ScheduledTask -TaskName $Daily -TaskPath '\' -ErrorAction Stop
 }catch{Save-Result $Id (Get-Observation) 'failed' 'START_FAILED';return}
 $watch=[Diagnostics.Stopwatch]::StartNew()
 $observed=$false;$lastProgress=-30
 while($watch.Elapsed.TotalSeconds -lt 16*60){
  Start-Sleep -Seconds 3
  $obs=Get-Observation
  if([long]$obs.lastRun -gt $baseline){$observed=$true}
  if($observed -and $obs.state -eq 'ready' -and $obs.outcome){
   Save-Result $Id $obs $obs.outcome $obs.code;return
  }
  if(!$observed -and $watch.Elapsed.TotalSeconds -gt 40 -and $obs.state -ne 'running'){
   Save-Result $Id $obs 'unverified' 'START_UNVERIFIED';return
  }
  if($watch.Elapsed.TotalSeconds-$lastProgress -ge 30){
   $lastProgress=$watch.Elapsed.TotalSeconds
   $stage='starting'
   if($obs.state -eq 'running'){
    $stage='running'
    try{$info=Get-ScheduledTaskInfo -TaskName $Daily -TaskPath '\';if((Get-LogEvidence $info.LastRunTime).importing){$stage='importing'}}catch{}
   }
   try{$null=Send-Report @{action='progress';id=$Id;task=$obs;stage=$stage}}catch{}
  }
 }
 Save-Result $Id (Get-Observation) 'unverified' 'RUN_TIMEOUT'
}
if($Install){
 $obs=Get-Observation
 if($obs.state -notin @('ready','running')){throw ('AlfaSync-Daily is not compatible: '+$obs.state+'. Existing task was not changed.')}
 $old=Get-ScheduledTask -TaskName $Bridge -TaskPath '\' -ErrorAction SilentlyContinue
 if($old -and $old.State -eq 'Running'){
  if($obs.state -eq 'running'){throw 'Wait until AlfaSync-Daily finishes.'}
  Stop-ScheduledTask -TaskName $Bridge -TaskPath '\'
 }
 $secure=Read-Host 'Paste the pairing key from Budget (hidden input)' -AsSecureString
 $plain=[System.Net.NetworkCredential]::new('', $secure).Password
 if($plain -notmatch '^[A-Za-z0-9_-]{1,180}\.[a-f0-9]{64}$'){throw 'Invalid key.'}
 $script:Token=$plain
 # Confirm key without claiming a launch.
 $null=Send-Report @{action='poll';task=@{state='unavailable'}}
 New-Item -ItemType Directory -Force -Path $Root|Out-Null
 if($PSCommandPath -ne $AgentPath){Copy-Item -LiteralPath $PSCommandPath -Destination $AgentPath -Force}
 [IO.File]::WriteAllText($TokenFile,($secure|ConvertFrom-SecureString),$Utf8)
 $plain=$null;$script:Token=$null
 $account=[Security.Principal.WindowsIdentity]::GetCurrent().Name
 $action=New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$AgentPath+'" -Run')
 $trigger=New-ScheduledTaskTrigger -AtLogOn -User $account
 $principal=New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited
 $settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
 Register-ScheduledTask -TaskName $Bridge -TaskPath '\' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force|Out-Null
 Start-ScheduledTask -TaskName $Bridge -TaskPath '\'
 Write-Host 'Bridge installed. AlfaSync-Daily and its schedule were not modified.'
 exit
}
if($Uninstall){
 if((Get-Observation).state -eq 'running'){throw 'Wait until AlfaSync-Daily finishes before uninstalling the bridge.'}
 Stop-ScheduledTask -TaskName $Bridge -TaskPath '\' -ErrorAction SilentlyContinue
 Unregister-ScheduledTask -TaskName $Bridge -TaskPath '\' -Confirm:$false -ErrorAction SilentlyContinue
 if(Test-Path -LiteralPath $Root){Remove-Item -LiteralPath $Root -Recurse -Force}
 Write-Host 'Bridge removed. Revoke its key in Budget. Daily schedule unchanged.'
 exit
}
if(!$Run){throw 'Use -Install or -Uninstall.'}
$mutex=New-Object System.Threading.Mutex($false,('Global\BudgetAlfaSyncBridge-'+$Sid))
$held=$false
try {
 try{$held=$mutex.WaitOne(0)}catch [System.Threading.AbandonedMutexException]{$held=$true}
 if(!$held){exit}
 $secure=Get-Content -LiteralPath $TokenFile -Raw|ConvertTo-SecureString
 $script:Token=[System.Net.NetworkCredential]::new('', $secure).Password
 while($true){
  try{
   if(Flush-Outbox){
    $response=Send-Report @{action='poll';task=(Get-Observation)}
    if($response.claim -match '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'){Run-Claim $response.claim}
   }
  }catch{
   # Never print token or raw HTTP/body/log output. Next poll may recover.
   $status=0;try{$status=[int]$_.Exception.Response.StatusCode}catch{}
   if($status -eq 401){exit}
  }
  Start-Sleep -Seconds 60
 }
}finally{if($held){$mutex.ReleaseMutex()};$mutex.Dispose()}
