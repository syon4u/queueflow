
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Clock } from 'lucide-react';
import { useStaffBreak } from '@/hooks/useStaffBreak';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import BreakTypeSelector from './break/BreakTypeSelector';

interface StaffBreakDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBreakStatusChange: () => void;
}

const StaffBreakDialog: React.FC<StaffBreakDialogProps> = ({
  open,
  onOpenChange,
  onBreakStatusChange
}) => {
  const { t } = useTranslation();
  const {
    isSubmitting,
    breakType,
    setBreakType,
    customDuration,
    setCustomDuration,
    handleTakeBreak,
    getDuration
  } = useStaffBreak(onBreakStatusChange);

  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => { if (open) setFailed(false); }, [open]);
  const onSubmit = async () => {
    setFailed(false);
    const success = await handleTakeBreak();
    if (success) {
      onOpenChange(false);
    } else setFailed(true);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{t('staff.takeABreak')}</DialogTitle>
          <DialogDescription>{t('staff.breakDescription')}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          <BreakTypeSelector
            breakType={breakType}
            onBreakTypeChange={setBreakType}
            customDuration={customDuration}
            onCustomDurationChange={setCustomDuration}
          />
          
        </div>

        {failed && <p role="alert">{t('staff.breakErrorDescription')}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button 
            onClick={onSubmit}
            disabled={isSubmitting}
            className="gap-2"
          >
            <Clock className="h-4 w-4" />
            {t('staff.startBreak', { duration: getDuration() })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default StaffBreakDialog;
