import {WarmSoundToggle} from './WarmSoundToggle';
import {SolisChromeContext} from './SolisHeader';
import React from 'react';
import { Plus, Upload } from 'lucide-react';
import {TerraIconButton,TerraNotificationButton,TerraSettingsButton} from './TerraIconButton';
import { PAGE_HEADING, ICON_ACTION, TOOLBAR_ACTION_QUIET, TOOLBAR_ACTION_PRIMARY } from './filterUiTokens';

interface TerraMobileHeaderProps {
  title: string;
  headingLabel?: string;
  brand?: React.ReactNode;
  onAdd?: () => void;
  addTitle?: string;
  onImport?: () => void;
  importTitle?: string;
  onOpenSettings?: () => void;
  onOpenNotifications?: () => void;
  rightExtra?: React.ReactNode;
  soundToggle?:boolean;
}

export const TerraMobileHeader: React.FC<TerraMobileHeaderProps> = ({
  title,
  headingLabel,brand,
  onAdd,
  addTitle = 'Добавить',
  onImport,
  importTitle = 'Импорт выписки',
  onOpenSettings,
  onOpenNotifications,
  rightExtra,soundToggle=false,
}) => {
  const externalChrome=React.useContext(SolisChromeContext);
  return (
    <header data-terra-mobile-header className="sticky top-0 z-30 bg-[var(--terra-canvas)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--terra-border)] shrink-0 transition-colors">
      {/* Section Title without app name with safe wrapping and truncation */}
      {brand||<h1 aria-label={headingLabel} className={`${PAGE_HEADING} terra-mobile-title`}>
        {title}
      </h1>}

      {/* Action Buttons with correct accessibility tap targets (minimum 44x44px) */}
      <div className="terra-mobile-actions flex flex-wrap items-center justify-end gap-1 max-w-full">
        {rightExtra}

        {onImport&&<TerraIconButton label={importTitle} onClick={onImport}><Upload size={18} strokeWidth={2.2} aria-hidden="true"/></TerraIconButton>}
        {onAdd&&<TerraIconButton label={addTitle} onClick={onAdd} tone="primary"><Plus size={20} strokeWidth={2.5} aria-hidden="true"/></TerraIconButton>}
        {!externalChrome&&onOpenNotifications&&<TerraNotificationButton onClick={onOpenNotifications}/>}
        {!externalChrome&&soundToggle&&<WarmSoundToggle/>}{!externalChrome&&onOpenSettings&&<TerraSettingsButton onClick={onOpenSettings}/>}
      </div>
    </header>
  );
};

export default TerraMobileHeader;
