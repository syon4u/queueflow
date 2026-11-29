
import { useTranslation } from 'react-i18next';
import React from 'react';
import { Loader2 } from 'lucide-react';

export const AuthLoadingState: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="text-center">
        <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
        <p role="status" className="text-gray-600">{t('common.loading')}</p>
      </div>
    </div>
  );
};
