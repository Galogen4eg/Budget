import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const get=name=>readFileSync(new URL('../components/'+name+'.tsx',import.meta.url),'utf8');

test('reference animation does not add a path to installation or session logout',()=>{
 const s=get('SettingsModal'),frame=get('SolisAuxiliaryDialog');
 assert.match(s,/<SolisAuxiliaryDialog kind="showInstallGuide" label="Установка приложения" role="dialog" surface=\{guideSurface\}/);
 assert.match(s,/<SolisAuxiliaryDialog kind="showLogoutConfirm" label="Выйти из профиля\?" role="alertdialog" surface=\{logoutSurface\}/);
 assert.match(s,/onClick=\{handleConfirmLogout\}/);assert.match(s,/onBackdrop=\{\(\) => !isLoggingOut && setShowLogoutConfirm\(false\)\}/);
 assert.match(frame,/role=\{present\?role:undefined\}/);assert.match(frame,/\{present&&children\}/);
 assert.match(frame,/useSolisModalMotion\(present,onMotionExit,surface.ref\)/);
 assert.doesNotMatch(frame,/handleConfirmLogout|handleInstall|saveToDatabase/);
});
