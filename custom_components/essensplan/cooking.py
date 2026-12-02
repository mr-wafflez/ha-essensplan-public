"""Cooking sessions and kitchen timers, kept in Home Assistant.

The state lives here instead of in the browser so a reloaded tablet resumes at the same
step, a phone shows the same step, timers keep running while the screen sleeps, and
Assist can move through the recipe. The pure functions below have no Home Assistant
imports and are unit tested on their own.
"""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
import re
from uuid import uuid4

from .nutrition import key as text_key

MAX_SESSIONS = 8
MAX_TIMERS = 10
SESSION_LIFETIME = timedelta(hours=24)

_UNITS = {'sekunde': 1, 'sekunden': 1, 'sek': 1, 's': 1,
          'minute': 60, 'minuten': 60, 'min': 60, 'm': 60,
          'stunde': 3600, 'stunden': 3600, 'std': 3600, 'h': 3600}
_WORDS = {'ein': 1, 'eine': 1, 'einer': 1, 'einen': 1, 'zwei': 2, 'drei': 3, 'vier': 4, 'funf': 5, 'sechs': 6,
          'sieben': 7, 'acht': 8, 'neun': 9, 'zehn': 10, 'elf': 11, 'zwolf': 12, 'dreizehn': 13, 'vierzehn': 14,
          'funfzehn': 15, 'sechzehn': 16, 'siebzehn': 17, 'achtzehn': 18, 'neunzehn': 19, 'zwanzig': 20,
          'dreissig': 30, 'vierzig': 40, 'funfzig': 50, 'sechzig': 60, 'neunzig': 90, 'halbe': 0.5, 'halb': 0.5,
          'anderthalb': 1.5, 'eineinhalb': 1.5, 'zweieinhalb': 2.5, 'viertel': 0.25, 'dreiviertel': 0.75}
# "20 Minuten", "10-12 Min.", "1,5 Std", "ca. 45 min" in step texts.
_STEP_TIME = re.compile(r'(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|bis)\s*(\d+(?:[.,]\d+)?))?\s*'
                        r'(Sekunden|Sek\.?|Minuten|Minute|Min\.?|Stunden|Stunde|Std\.?)(?![a-zäöü])', re.I)


def is_section(text):
    """A short line ending with a colon, such as "Für die Soße:", heads a section of a recipe."""
    text = (text or '').strip()
    return text.endswith(':') and '\n' not in text and 1 < len(text) <= 60


def initial_cooking():
    return {'sessions': {}, 'timers': {}, 'active': None}


def parse_duration(text):
    """Seconds from a spoken or typed duration such as "10 Minuten", "anderthalb Stunden", "1:30"."""
    if not isinstance(text, str):
        return None
    raw = text.strip().lower()
    if match := re.fullmatch(r'(\d{1,2}):(\d{2})', raw):
        return int(match[1]) * 60 + int(match[2])
    words = text_key(raw.replace(',', ' komma ')).replace(' komma ', '.').split()
    total, number, found = 0.0, None, False
    for word in words:
        if re.fullmatch(r'\d+(?:\.\d+)?', word):
            number = (number or 0) + float(word)
        elif word in _WORDS:
            value = _WORDS[word]
            # "eine halbe Stunde", "zwei einhalb" stay readable.
            number = value if number is None or value >= 1 else (number * value if word.startswith('halb') else number + value)
        elif word in ('und', 'einhalb'):
            if word == 'einhalb':
                number = (number or 0) + 0.5
        elif word in _UNITS:
            total += (1 if number is None else number) * _UNITS[word]
            number, found = None, True
    if not found and number is not None:
        total, found = number * 60, True  # a bare number means minutes
    seconds = round(total)
    return seconds if found and 0 < seconds <= 86400 else None


def step_timers(step):
    """Durations named in a step, with the lower bound of a range: "10-12 Minuten" -> 10 Minuten."""
    result = []
    for match in _STEP_TIME.finditer(step or ''):
        amount = float(match[1].replace(',', '.'))
        unit = match[3].lower().rstrip('.')
        factor = 1 if unit.startswith('sek') else 3600 if unit.startswith(('std', 'stunde')) else 60
        seconds = round(amount * factor)
        if 0 < seconds <= 86400 and seconds not in [t['seconds'] for t in result]:
            result.append({'seconds': seconds, 'label': duration_label(seconds)})
    return result


def duration_label(seconds):
    hours, rest = divmod(int(seconds), 3600)
    minutes, secs = divmod(rest, 60)
    parts = ([f'{hours} Std.'] if hours else []) + ([f'{minutes} Min.'] if minutes else []) + ([f'{secs} Sek.'] if secs else [])
    return ' '.join(parts) or '0 Sek.'


def _iso(moment):
    return moment.astimezone(timezone.utc).isoformat()


def _number(value, minimum, maximum, message):
    try:
        number = Decimal(str(value).replace(',', '.'))
    except Exception as err:  # noqa: BLE001 - any parse problem is a user error
        raise ValueError(message) from err
    if not number.is_finite() or not minimum <= number <= maximum:
        raise ValueError(message)
    return format(number.normalize(), 'f')


def _session(state, payload):
    session = state['sessions'].get(payload.get('session_id'))
    if session is None:
        raise ValueError('Diese Kochsitzung ist beendet.')
    return session


def _timer(state, payload):
    timer = state['timers'].get(payload.get('timer_id'))
    if timer is None:
        raise ValueError('Diesen Timer gibt es nicht mehr.')
    return timer


def expire(state, now):
    """Running timers whose time is up start ringing; returns their ids."""
    rung = []
    for timer in state['timers'].values():
        if timer['state'] == 'running' and datetime.fromisoformat(timer['ends_at']) <= now:
            timer['state'] = 'ringing'
            rung.append(timer['id'])
    return rung


def cleanup(state, now):
    for sid, session in list(state['sessions'].items()):
        if datetime.fromisoformat(session['updated']) < now - SESSION_LIFETIME:
            del state['sessions'][sid]
    for tid, timer in list(state['timers'].items()):
        if timer.get('session_id') and timer['session_id'] not in state['sessions'] and timer['state'] != 'ringing':
            del state['timers'][tid]
    if state.get('active') not in state['sessions']:
        state['active'] = next(iter(sorted(state['sessions'].values(), key=lambda s: s['updated'], reverse=True)),
                               {}).get('id')


def cook(state, action, payload, now, recipes, plan_servings=None):
    """Apply one cooking action to a copy. Raises ValueError for anything invalid."""
    result = deepcopy(state)
    stamp = _iso(now)
    if action == 'start':
        recipe = recipes.get(payload.get('recipe_id'))
        if recipe is None:
            raise ValueError('Rezept existiert nicht mehr')
        date, slot = payload.get('date'), payload.get('slot')
        if (date is None) != (slot is None) or (date is not None and (
                not isinstance(date, str) or type(slot) is not int or not 0 <= slot < 6)):
            raise ValueError('Ungültiges Gericht im Plan')
        same = next((s for s in result['sessions'].values() if s['recipe_id'] == recipe['id']
                     and s.get('date') == date and s.get('slot') == slot), None)
        if same is None:
            if len(result['sessions']) >= MAX_SESSIONS:
                oldest = min(result['sessions'].values(), key=lambda s: s['updated'])
                del result['sessions'][oldest['id']]
            portions = payload.get('portions', plan_servings or recipe['servings'])
            same = {'id': uuid4().hex, 'recipe_id': recipe['id'], 'date': date, 'slot': slot,
                    'portions': _number(portions, Decimal('0.1'), Decimal(100), 'Portionen zwischen 0,1 und 100'),
                    'step': 0, 'checked': [], 'missing': {}, 'overrides': {}, 'started': stamp}
            result['sessions'][same['id']] = same
        same['updated'] = stamp
        result['active'] = same['id']
        return result, same['id']
    if action == 'update':
        session = _session(result, payload)
        recipe = recipes.get(session['recipe_id'])
        if recipe is None:
            raise ValueError('Rezept existiert nicht mehr')
        count = len(recipe['ingredients'])
        if 'step' in payload:
            if type(payload['step']) is not int or not 0 <= payload['step'] <= len(recipe['steps']):
                raise ValueError('Ungültiger Schritt')
            session['step'] = payload['step']
        if 'checked' in payload:
            checked = payload['checked']
            if not isinstance(checked, list) or any(type(i) is not int or not 0 <= i < count for i in checked):
                raise ValueError('Ungültige Zutat')
            session['checked'] = sorted(set(checked))
        if 'portions' in payload:
            session['portions'] = _number(payload['portions'], Decimal('0.1'), Decimal(100), 'Portionen zwischen 0,1 und 100')
        if 'overrides' in payload:
            overrides = payload['overrides']
            if not isinstance(overrides, dict) or len(overrides) > count:
                raise ValueError('Ungültige Mengen')
            cleaned = {}
            for index, value in overrides.items():
                if not str(index).isdigit() or int(index) >= count or recipe['ingredients'][int(index)]['quantity'] is None:
                    raise ValueError('Ungültige Zutat')
                cleaned[str(int(index))] = _number(value, Decimal('0.001'), Decimal(1000000), 'Menge muss größer als 0 sein')
            session['overrides'] = cleaned
        session['updated'] = stamp
        result['active'] = session['id']
        return result, session['id']
    if action == 'end':
        session = _session(result, payload)
        del result['sessions'][session['id']]
        for tid, timer in list(result['timers'].items()):
            if timer.get('session_id') == session['id']:
                del result['timers'][tid]
        cleanup(result, now)
        return result, None
    if action == 'timer_start':
        seconds = payload.get('seconds')
        if type(seconds) is not int or not 1 <= seconds <= 86400:
            raise ValueError('Timer zwischen 1 Sekunde und 24 Stunden')
        label = payload.get('label') or duration_label(seconds)
        if not isinstance(label, str) or len(label) > 80:
            raise ValueError('Timer-Name ist zu lang')
        session_id = payload.get('session_id')
        if session_id is not None and session_id not in result['sessions']:
            raise ValueError('Diese Kochsitzung ist beendet.')
        if len(result['timers']) >= MAX_TIMERS:
            raise ValueError(f'Höchstens {MAX_TIMERS} Timer gleichzeitig')
        timer = {'id': uuid4().hex, 'session_id': session_id, 'label': label.strip(), 'seconds': seconds,
                 'state': 'running', 'ends_at': _iso(now + timedelta(seconds=seconds)), 'remaining': None,
                 'step': payload.get('step') if type(payload.get('step')) is int else None}
        result['timers'][timer['id']] = timer
        return result, timer['id']
    if action in ('timer_pause', 'timer_resume', 'timer_cancel'):
        timer = _timer(result, payload)
        if action == 'timer_cancel':
            del result['timers'][timer['id']]
        elif action == 'timer_pause' and timer['state'] == 'running':
            left = (datetime.fromisoformat(timer['ends_at']) - now).total_seconds()
            timer.update(state='paused', remaining=max(1, round(left)), ends_at=None)
        elif action == 'timer_resume' and timer['state'] == 'paused':
            timer.update(state='running', ends_at=_iso(now + timedelta(seconds=timer['remaining'])), remaining=None)
        return result, timer['id']
    raise ValueError('Unbekannte Kochaktion')


def scaled_amount(recipe, session, index):
    """Text such as "250 g Hackfleisch" for the session's portions and own amounts."""
    item = recipe['ingredients'][index]
    if item['quantity'] is None:
        return item['name']
    own = session.get('overrides', {}).get(str(index))
    value = Decimal(own) if own else (Decimal(item['quantity']) * Decimal(session['portions']) / Decimal(recipe['servings']))
    text = format(value.quantize(Decimal('0.01'), ROUND_HALF_UP).normalize(), 'f').replace('.', ',')
    return ' '.join(part for part in (text, item['unit'], item['name']) if part)


def find_ingredient(recipe, spoken):
    """Index of the ingredient that best matches a spoken name, or None."""
    wanted = set(text_key(spoken or '').split()) - {'brauche', 'ich', 'brauch', 'man', 'davon', 'vom', 'von', 'der', 'die', 'das'}
    if not wanted:
        return None
    best, score = None, 0
    for index, item in enumerate(recipe['ingredients']):
        words = set(text_key(item['name']).split())
        hits = sum(1 for w in wanted if any(n.startswith(w[:5]) or w.startswith(n[:5]) for n in words if len(n) > 2))
        if hits > score:
            best, score = index, hits
    return best
