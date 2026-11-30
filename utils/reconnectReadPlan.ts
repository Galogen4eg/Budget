export function reconnectReadPlan(input:{authenticated:boolean;financialError:boolean;workspaceError:boolean;now:number;retryAfter:number}):{financial:boolean;workspace:boolean}{
 const allowed=input.authenticated&&input.now>=input.retryAfter;
 return {financial:allowed&&input.financialError,workspace:allowed&&input.workspaceError};
}
