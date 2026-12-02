import { useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

function usePopup() {
  const [open, setOpen] = useState(false);
  return { open, setOpen, events: {
    onBlur: event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    },
    onKeyDown: event => {
      if (event.key !== 'Escape' || !open) return;
      event.preventDefault();
      event.currentTarget.firstElementChild.focus();
      setOpen(false);
    },
  } };
}

export function SelectMenu({ id, value, options, onChange, icon: Icon }) {
  const { open, setOpen, events } = usePopup();
  return (
    <div className="trip-picker" {...events}>
      <button id={id} type="button" className="trip-picker-trigger" aria-expanded={open}
        aria-controls={open ? id + '-options' : undefined} onClick={() => setOpen(!open)}>
        {Icon && <Icon size={17} aria-hidden="true" />}
        <span>{options.find(option => String(option.value) === String(value))?.label}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && <div id={id + '-options'} className="trip-picker-popup" aria-labelledby={id} role="group">
        {options.map(option => (
          <button key={option.value} type="button" aria-pressed={String(option.value) === String(value)} disabled={option.disabled}
            onClick={event => {
              event.currentTarget.closest('.trip-picker').firstElementChild.focus();
              onChange(option.value);
              setOpen(false);
            }}>{option.label}</button>
        ))}
      </div>}
    </div>
  );
}

const dateLabel = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthStart = date => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));

export function DatePicker({ id, value, onChange, min, max }) {
  const { open, setOpen, events } = usePopup();
  const [month, setMonth] = useState(() => monthStart(new Date()));
  const year = month.getUTCFullYear();
  const index = month.getUTCMonth();
  const firstWeekday = (month.getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  const move = offset => setMonth(new Date(Date.UTC(year, index + offset, 1)));

  return (
    <div className="trip-picker" {...events}>
      <button id={id} type="button" className="trip-picker-trigger" aria-expanded={open}
        aria-controls={open ? id + '-calendar' : undefined} onClick={() => {
          if (!open) setMonth(monthStart(value || min ? new Date((value || min) + 'T00:00:00Z') : new Date()));
          setOpen(!open);
        }}>
        <CalendarDays size={17} aria-hidden="true" />
        <span>{value ? dateLabel.format(new Date(value + 'T00:00:00Z')) : 'Choose a date'}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && <div className="trip-picker-popup calendar-popup" id={id + '-calendar'} role="group" aria-label="Calendar">
        <div className="calendar-header">
          <button type="button" aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft size={17} /></button>
          <strong aria-live="polite">{monthLabel.format(month)}</strong>
          <button type="button" aria-label="Next month" onClick={() => move(1)}><ChevronRight size={17} /></button>
        </div>
        <div className="calendar-grid">
          {weekdays.map(day => <small key={day}>{day}</small>)}
          {Array.from({ length: firstWeekday }, (_, i) => <span key={'space-' + i} />)}
          {Array.from({ length }, (_, i) => {
            const day = new Date(Date.UTC(year, index, i + 1));
            const date = day.toISOString().slice(0, 10);
            return <button key={date} type="button" aria-label={dateLabel.format(day)} aria-pressed={date === value}
              disabled={Boolean((min && date < min) || (max && date > max))} onClick={event => {
                event.currentTarget.closest('.trip-picker').firstElementChild.focus();
                onChange(date);
                setOpen(false);
              }}>{i + 1}</button>;
          })}
        </div>
      </div>}
    </div>
  );
}
