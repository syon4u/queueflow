
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';

interface LocationState {
  from?: {
    pathname: string;
  };
}

export const useAuthPageLogic = () => {
  const { t } = useTranslation();
  const { user, role, loading, signIn, signUp } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [confirmationRequired, setConfirmationRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const state = location.state as LocationState;

  // Handle OAuth callback
  useEffect(() => {
    if (searchParams.has('error')) setError(t('auth.signInError'));
  }, [searchParams, t]);

  const handleSignIn = async (email: string, password: string) => {
    setIsLoading(true);
    setError(null);
    setConfirmationRequired(false);

    try {
      const { error } = await signIn(email, password);
      
      if (error) {
        const unconfirmed = typeof error === 'object' && 'code' in error && error.code === 'email_not_confirmed';
        setError(t(unconfirmed ? 'auth.confirmInstructions' : 'auth.signInError'));
      }
    } catch {
      setError(t('auth.retryError'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignUp = async (formData: {
    email: string;
    password: string;
    confirmPassword: string;
    firstName: string;
    lastName: string;
  }) => {
    setIsLoading(true);
    setError(null);
    setConfirmationRequired(false);

    // Validate passwords match
    if (formData.password !== formData.confirmPassword) {
      setError(t('auth.mismatch'));
      setIsLoading(false);
      return;
    }

    // Validate password strength
    if (formData.password.length < 6) {
      setError(t('auth.tooShort'));
      setIsLoading(false);
      return;
    }

    try {
      const { error, confirmationRequired } = await signUp(formData.email, formData.password, {
        first_name: formData.firstName,
        last_name: formData.lastName
      });
      
      if (error) {
        setError(t('auth.signUpError'));
      } else {
        setConfirmationRequired(!!confirmationRequired);
      }
    } catch {
      setError(t('auth.retryError'));
    } finally {
      setIsLoading(false);
    }
  };

  return {
    user,
    role,
    loading,
    isLoading,
    error,
    state,
    confirmationRequired,
    handleSignIn,
    handleSignUp
  };
};
