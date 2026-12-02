import { useEffect, useState } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { Placeholder } from './Placeholder';
import { SecuritySettings } from './SecuritySettings';
import { ACCENT_PRESETS, DEFAULT_ACCENT, useTheme, type ColourMode } from '../theme/ThemeProvider';
import { normalizeHex } from '../theme/color';

const SECTIONS = [
  { slug: 'appearance', label: 'Appearance', phase: '' },
  { slug: 'general', label: 'General', phase: 'Phase 8 – Settings and exports' },
  { slug: 'registration', label: 'Registration', phase: 'Phase 4 – Registration and approval' },
  { slug: 'vendor-approval', label: 'Vendor approval', phase: 'Phase 4 – Registration and approval' },
  { slug: 'notifications', label: 'Notifications', phase: 'Phase 7 – Monitoring and notifications' },
  { slug: 'media-storage', label: 'Media storage', phase: 'Phase 5 – Product and media management' },
  { slug: 'security', label: 'Security', phase: '' },
  { slug: 'roles-permissions', label: 'Roles and permissions', phase: 'Phase 8 – Settings and exports' },
];

const MODES: { value: ColourMode; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

function Appearance() {
  const { mode, accent, textAdjusted, setMode, setAccent, reset } = useTheme();
  const [hexText, setHexText] = useState(accent);
  const hexValid = normalizeHex(hexText) !== null;

  useEffect(() => setHexText(accent), [accent]);

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-head">
          <h2>Colour mode</h2>
        </div>
        <div className="seg" role="radiogroup" aria-label="Colour mode">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={mode === m.value}
              className={'seg-btn' + (mode === m.value ? ' on' : '')}
              onClick={() => setMode(m.value)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="hint">System follows your device setting and updates automatically.</p>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Accent colour</h2>
          <button type="button" className="btn btn-sm" onClick={reset}>
            <RotateCcw size={14} aria-hidden="true" /> Reset to defaults
          </button>
        </div>

        <div className="swatches" role="radiogroup" aria-label="Preset accent colours">
          {ACCENT_PRESETS.map((p) => (
            <button
              key={p.hex}
              type="button"
              role="radio"
              aria-checked={accent === p.hex}
              className={'swatch' + (accent === p.hex ? ' on' : '')}
              onClick={() => setAccent(p.hex)}
            >
              <span className="swatch-dot" style={{ background: p.hex }} />
              {p.name}
            </button>
          ))}
        </div>

        <div className="hex-row">
          <label className="field">
            <span>Custom HEX colour</span>
            <input
              className={'input' + (hexValid ? '' : ' invalid')}
              value={hexText}
              onChange={(e) => {
                setHexText(e.target.value);
                const n = normalizeHex(e.target.value);
                if (n) setAccent(n);
              }}
              spellCheck={false}
              maxLength={7}
              aria-invalid={!hexValid}
              placeholder={DEFAULT_ACCENT}
            />
            {!hexValid && <span className="error">Enter a 6-digit HEX value such as #267A68.</span>}
          </label>
          <label className="field">
            <span>Picker</span>
            <input
              type="color"
              className="color-input"
              value={accent.toLowerCase()}
              onChange={(e) => setAccent(e.target.value)}
              aria-label="Pick a custom accent colour"
            />
          </label>
        </div>

        {textAdjusted && (
          <p className="hint">
            This colour is a little faint for small text on the current background, so links and small
            accent text use a slightly adjusted shade for readability. Buttons and fills use your exact
            colour.
          </p>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Live preview</h2>
        </div>
        <p className="hint">Everything in the app already follows your choice; this is a sample.</p>
        <div className="preview">
          <div className="preview-row">
            <button type="button" className="btn btn-primary">Primary button</button>
            <button type="button" className="btn">Secondary</button>
            <a href="#preview" className="link" onClick={(e) => e.preventDefault()}>A link</a>
            <span className="badge">Badge</span>
          </div>
          <div className="tabs" role="tablist" aria-label="Preview tabs">
            <span role="tab" aria-selected="true" className="tab on">Selected tab</span>
            <span role="tab" aria-selected="false" className="tab">Another tab</span>
          </div>
          <div className="progress" role="progressbar" aria-valuenow={60} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: '60%' }} />
          </div>
        </div>
      </section>
    </div>
  );
}

export function Settings() {
  const { section = 'appearance' } = useParams();
  const current = SECTIONS.find((s) => s.slug === section);

  return (
    <div>
      <h1 className="page-title">Settings</h1>
      <div className="settings">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map((s) => (
            <NavLink
              key={s.slug}
              to={`/settings/${s.slug}`}
              className={({ isActive }) => 'settings-link' + (isActive ? ' active' : '')}
            >
              {s.label}
            </NavLink>
          ))}
        </nav>
        <div className="settings-body">
          {!current ? (
            <Placeholder title="Unknown section" phase="This settings section does not exist" />
          ) : current.slug === 'appearance' ? (
            <Appearance />
          ) : current.slug === 'security' ? (
            <SecuritySettings />
          ) : (
            <Placeholder title={current.label} phase={current.phase} />
          )}
        </div>
      </div>
    </div>
  );
}
