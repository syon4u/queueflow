
import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ArrowLeft, Mail } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface ForgotPasswordFormProps {
  onBackToLogin: () => void;
}

export const ForgotPasswordForm: React.FC<ForgotPasswordFormProps> = ({ onBackToLogin }) => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: new URL(import.meta.env.BASE_URL + 'reset-password', window.location.origin).href,
      });

      if (error) {
        toast({
          title: t('common.error'),
          description: t('auth.retryError'),
          variant: 'destructive',
        });
      } else {
        setIsSubmitted(true);
      }
    } catch {
      toast({
        title: t('common.error'),
        description: t('auth.retryError'),
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  if (isSubmitted) {
    return (
      <div className="space-y-4">
        <div role="status" className="text-center space-y-2">
          <Mail className="h-12 w-12 mx-auto text-green-600" />
          <h3 className="text-lg font-medium">{t('auth.checkEmail')}</h3>
          <p className="text-sm text-muted-foreground">
            {t('auth.sentIfRegistered', { email })}
          </p>
        </div>

        <Button
          variant="outline"
          onClick={onBackToLogin}
          className="w-full"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          {t('auth.backToSignIn')}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <h3 className="text-lg font-medium">{t('auth.resetHeading')}</h3>
        <p className="text-sm text-muted-foreground">
          {t('auth.resetInstructions')}
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="reset-email">{t('auth.email')}</Label>
        <Input
          id="reset-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>

      <div className="space-y-2">
        <Button type="submit" className="w-full" disabled={isLoading || !email}>
          {isLoading ? t('auth.sending') : t('auth.sendInstructions')}
        </Button>
        
        <Button
          type="button"
          variant="ghost"
          onClick={onBackToLogin}
          className="w-full"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          {t('auth.backToSignIn')}
        </Button>
      </div>
    </form>
  );
};
