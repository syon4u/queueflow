
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SignInForm } from './SignInForm';
import { SignUpForm } from './SignUpForm';
import { ForgotPasswordForm } from './ForgotPasswordForm';

interface AuthTabsProps {
  error: string | null;
  isLoading: boolean;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (data: {
    email: string;
    password: string;
    confirmPassword: string;
    firstName: string;
    lastName: string;
  }) => Promise<void>;
}

export const AuthTabs: React.FC<AuthTabsProps> = ({
  error,
  isLoading,
  onSignIn,
  onSignUp
}) => {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const showForgotPassword = params.get('recovery') === '1';
  function setShowForgotPassword(show: boolean) {
    const next = new URLSearchParams(params);
    if (show) next.set('recovery', '1');
    else next.delete('recovery');
    setParams(next, { replace: true });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('auth.title')}</CardTitle>
        <CardDescription>
          {showForgotPassword 
            ? t('auth.resetHeading')
            : t('auth.accountDescription')
          }
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {showForgotPassword ? (
          <ForgotPasswordForm onBackToLogin={() => setShowForgotPassword(false)} />
        ) : (
          <Tabs defaultValue="signin" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="signin">{t('auth.signIn')}</TabsTrigger>
              <TabsTrigger value="signup">{t('auth.signUp')}</TabsTrigger>
            </TabsList>

            <TabsContent value="signin" className="space-y-4">
              <SignInForm 
                onSubmit={onSignIn} 
                isLoading={isLoading}
                onForgotPassword={() => setShowForgotPassword(true)}
              />
            </TabsContent>

            <TabsContent value="signup" className="space-y-4">
              <SignUpForm onSubmit={onSignUp} isLoading={isLoading} />
            </TabsContent>
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
};
