
import { useTranslation } from 'react-i18next';
import React from 'react';
import { Navigate } from 'react-router-dom';
import { AuthHeader } from '@/components/auth/AuthHeader';
import { AuthTabs } from '@/components/auth/AuthTabs';
import { AuthLoadingState } from '@/components/auth/AuthLoadingState';
import { useAuthPageLogic } from '@/hooks/auth/useAuthPageLogic';

const AuthPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    user,
    role,
    confirmationRequired,
    loading,
    isLoading,
    error,
    state,
    handleSignIn,
    handleSignUp
  } = useAuthPageLogic();

  // Show loading while auth state is being determined
  if (loading) {
    return <AuthLoadingState />;
  }

  // If user is authenticated, redirect to appropriate page
  if (user && role && new URLSearchParams(window.location.search).get('recovery') !== '1') {
    const redirectTo = { admin: '/admin', power_user: '/power-user', manager: '/performance-report', staff: '/staff', customer: '/customer' }[role];
    return <Navigate to={state?.from?.pathname || redirectTo} replace />;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <AuthHeader />
        {confirmationRequired && <p role="status">{t('auth.confirmInstructions')}</p>}
        <AuthTabs
          error={error}
          isLoading={isLoading}
          onSignIn={handleSignIn}
          onSignUp={handleSignUp}
        />
      </div>
    </div>
  );
};

export default AuthPage;
