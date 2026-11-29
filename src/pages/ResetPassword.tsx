
import { useTranslation } from 'react-i18next';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Lock, CheckCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

const ResetPassword = () => {
  const { t } = useTranslation();
  const [invalid, setInvalid] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [ready, setReady] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    // The Auth client consumes the recovery callback before this lazy route mounts.
    let active = true;
    if ([window.location.hash.slice(1), window.location.search.slice(1)].some(part => {
      const params = new URLSearchParams(part);
      return params.has('error') || params.has('error_code');
    })) { setInvalid(true); return; }
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session) setReady(true);
      else setInvalid(true);
    }).catch(() => { if (active) setInvalid(true); });
    return () => { active = false; };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!ready) return;
    if (password !== confirmPassword) {
      toast({
        title: t('auth.mismatch'),
        variant: 'destructive',
      });
      return;
    }

    if (password.length < 6) {
      toast({
        title: t('auth.tooShort'),
        variant: 'destructive',
      });
      return;
    }

    setIsLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password: password,
      });

      if (error) {
        toast({
          title: t('common.error'),
          description: t('auth.retryError'),
          variant: 'destructive',
        });
      } else {
        setIsSuccess(true);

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

  if (invalid) return <main className="max-w-md mx-auto space-y-4 p-6">
    <p role="alert">{t('auth.invalidRecovery')}</p>
    <Button onClick={() => navigate('/auth?recovery=1', {replace:true})}>{t('auth.requestRecovery')}</Button>
  </main>;
  if (isSuccess) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
        <Card className="w-full max-w-md">
          <CardContent className="pt-6">
            <div role="status" className="text-center space-y-4">
              <CheckCircle className="h-12 w-12 mx-auto text-green-600" />
              <h2 className="text-xl font-semibold">{t('auth.updatedHeading')}</h2>
              <p className="text-muted-foreground">
                {t('auth.updated')}
              </p>
              <Button onClick={() => navigate('/auth')} className="w-full">
                {t('auth.continue')}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5" />
            {t('auth.resetHeading')}
          </CardTitle>
          <CardDescription>
            {t('auth.newInstructions')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-password">{t('auth.newPassword')}</Label>
              <Input
                id="new-password" autoComplete="new-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm-password">{t('auth.confirmPassword')}</Label>
              <Input
                id="confirm-password" autoComplete="new-password"
                type="password"
                aria-invalid={!!confirmPassword && password !== confirmPassword}
                aria-describedby={confirmPassword && password !== confirmPassword ? "reset-mismatch" : undefined}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>

            {confirmPassword && password !== confirmPassword && (
              <Alert variant="destructive">
                <AlertDescription id="reset-mismatch">
                  {t('auth.mismatch')}
                </AlertDescription>
              </Alert>
            )}

            <Button 
              type="submit" 
              className="w-full" 
              disabled={!ready || isLoading || !password || !confirmPassword || password !== confirmPassword}
            >
              {isLoading ? t('auth.updating') : t('auth.updatePassword')}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default ResetPassword;
