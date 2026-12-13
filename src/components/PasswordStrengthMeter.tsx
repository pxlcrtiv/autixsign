import { checkPasswordStrength } from '@/lib/policy';

/**
 * Live password strength feedback for the signup form (ticket #24).
 * Renders the score bar and the remaining requirement hints from the same
 * PASSWORD_POLICY that gates the submit (ADR-0001).
 */
export function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  const strength = checkPasswordStrength(password);

  return (
    <div data-testid="password-strength" className="mt-2 space-y-1">
      <div className="flex items-center gap-2">
        <div className="h-1.5 flex-1 rounded bg-muted overflow-hidden">
          <div
            className={`h-1.5 transition-all ${
              strength.isStrong
                ? 'bg-green-500'
                : strength.score >= 3
                  ? 'bg-yellow-500'
                  : 'bg-red-500'
            }`}
            style={{ width: `${(strength.score / 5) * 100}%` }}
          />
        </div>
        <span
          className={`text-xs ${
            strength.isStrong ? 'text-green-600 font-medium' : 'text-muted-foreground'
          }`}
        >
          {strength.isStrong ? 'Strong password' : `Strength ${strength.score}/5`}
        </span>
      </div>
      {strength.feedback.length > 0 && (
        <ul className="text-xs text-muted-foreground list-disc list-inside space-y-0.5">
          {strength.feedback.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
