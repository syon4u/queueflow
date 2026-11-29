
import { useTranslation } from 'react-i18next';
import React from 'react';

export const AuthHeader: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="text-center">
      <h2 className="mt-6 text-3xl font-extrabold text-gray-900">
        QueueFlow
      </h2>
      <p className="mt-2 text-sm text-gray-600">
        {t('auth.portalDescription')}
      </p>
    </div>
  );
};
