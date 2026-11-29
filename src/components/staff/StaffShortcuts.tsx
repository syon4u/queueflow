
import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useTranslation } from 'react-i18next';

interface StaffShortcutsProps {
  open: boolean;
  onClose: () => void;
}

const StaffShortcuts: React.FC<StaffShortcutsProps> = ({ open, onClose }) => {
  const { t } = useTranslation();
  
  const shortcuts = [
    { key: 'Tab / Shift+Tab', description: t('staff.moveFocus') },
    { key: 'Enter / Space', description: t('staff.activateControl') },
    { key: 'Esc', description: t('staff.dismissDialog') },
    { key: 'Ctrl+B / ⌘B', description: t('staff.toggleNavigation') },
  ];
  
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('staff.keyboardShortcuts')}</DialogTitle>
          <DialogDescription>
            {t('staff.shortcutsDescription')}
          </DialogDescription>
        </DialogHeader>
        
        <div className="py-4">
          <div className="grid grid-cols-2 gap-4">
            {shortcuts.map((shortcut) => (
              <div key={shortcut.key} className="flex items-center">
                <kbd className="px-2 py-1.5 text-xs font-semibold text-gray-800 bg-gray-100 border border-gray-200 rounded-lg">
                  {shortcut.key}
                </kbd>
                <span className="ml-2 text-sm">{shortcut.description}</span>
              </div>
            ))}
          </div>
        </div>
        
        <DialogFooter>
          <Button onClick={onClose}>{t('common.close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default StaffShortcuts;
