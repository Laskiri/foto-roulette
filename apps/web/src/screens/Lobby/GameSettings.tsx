import {
  ANSWER_SECONDS_OPTIONS,
  ROUND_COUNT_OPTIONS,
  type RoomSettings,
  type RoomSettingsPatch,
} from '@foto-roulette/shared';
import { Button, Card } from '../../ui';

interface GameSettingsProps {
  settings: RoomSettings;
  /** Only the host changes settings; everyone else reads them. */
  editable: boolean;
  online: boolean;
  onChange: (patch: RoomSettingsPatch) => void;
}

export function GameSettings({ settings, editable, online, onChange }: GameSettingsProps) {
  const disabled = !editable || !online;
  return (
    <Card>
      <div className={editable ? 'lobby-settings' : 'lobby-settings lobby-settings-readonly'}>
        <h2 className="lobby-heading">Spilindstillinger</h2>
        {!editable && <p className="lobby-note">Kun værten kan ændre indstillingerne.</p>}
        <Choice
          label="Antal runder"
          name="rounds"
          options={ROUND_COUNT_OPTIONS}
          selected={settings.roundCount}
          format={String}
          disabled={disabled}
          onSelect={(roundCount) => onChange({ roundCount })}
        />
        <Choice
          label="Svartid"
          name="seconds"
          options={ANSWER_SECONDS_OPTIONS}
          selected={settings.answerSeconds}
          format={(seconds) => `${seconds} s`}
          disabled={disabled}
          onSelect={(answerSeconds) => onChange({ answerSeconds })}
        />
        <button
          type="button"
          role="switch"
          aria-checked={settings.plantMode}
          className="lobby-switch"
          disabled={disabled}
          onClick={() => onChange({ plantMode: !settings.plantMode })}
        >
          <span>🌱 Plant et foto</span>
          <span className="lobby-switch-track" aria-hidden="true" />
        </button>
      </div>
    </Card>
  );
}

interface ChoiceProps<T extends number> {
  label: string;
  name: 'rounds' | 'seconds';
  options: readonly T[];
  selected: T;
  format: (value: T) => string;
  disabled: boolean;
  onSelect: (value: T) => void;
}

function Choice<T extends number>(props: ChoiceProps<T>) {
  const labelId = `lobby-${props.name}`;
  return (
    <div
      className={`lobby-choice lobby-choice-${props.name}`}
      role="group"
      aria-labelledby={labelId}
    >
      <span id={labelId}>{props.label}</span>
      <div className="lobby-options">
        {props.options.map((value) => (
          <Button
            key={value}
            variant="secondary"
            className="lobby-option"
            aria-pressed={value === props.selected}
            disabled={props.disabled}
            onClick={() => {
              if (value !== props.selected) props.onSelect(value);
            }}
          >
            {props.format(value)}
          </Button>
        ))}
      </div>
    </div>
  );
}
