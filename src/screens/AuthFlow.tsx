import { useState } from 'react';
import { WelcomeScreen } from './Welcome';
import { AuthForm } from './AuthForm';
import { OnboardingScreen } from './Onboarding';
import type { Side } from '../lib/analyzer';

type Step = 'welcome' | 'login' | 'register' | 'about' | 'onboarding';

interface Props {
  side: Side;
  onSideChange: (side: Side) => void;
  onAuthed: (email: string) => void;
}

export function AuthFlow({ side, onSideChange, onAuthed }: Props) {
  const [step, setStep] = useState<Step>('welcome');
  const [newEmail, setNewEmail] = useState('');

  if (step === 'welcome') {
    return (
      <WelcomeScreen
        onLogin={() => setStep('login')}
        onRegister={() => setStep('register')}
        onAbout={() => setStep('about')}
      />
    );
  }
  if (step === 'about') {
    return (
      <OnboardingScreen primaryLabel="Create an account" onPrimary={() => setStep('register')} onBack={() => setStep('welcome')} />
    );
  }
  if (step === 'onboarding') {
    return (
      <OnboardingScreen
        primaryLabel="Start training"
        onPrimary={() => onAuthed(newEmail)}
        footPicker={{ side, onChange: onSideChange }}
      />
    );
  }
  return (
    <AuthForm
      mode={step}
      onSwitch={setStep}
      onBack={() => setStep('welcome')}
      onDone={(email) => {
        if (step === 'register') {
          setNewEmail(email);
          setStep('onboarding');
        } else {
          onAuthed(email);
        }
      }}
    />
  );
}
