"""Recipe validation and deterministic shopping aggregation, without HA dependencies."""
from copy import deepcopy
from datetime import date, timedelta
from decimal import Decimal, localcontext
from hashlib import sha256
import re
import unicodedata
from uuid import uuid4

from .sections import section_for

from .nutrition import (is_ignored, is_ingredient_section, key as ingredient_key, parse_decimal, validate_assignment,
                        validate_ingredient)

UNITS = {'g': ('g', 1), 'kg': ('g', 1000), 'ml': ('ml', 1), 'l': ('ml', 1000),
         'stück': ('Stück', 1), 'stk': ('Stück', 1), 'el': ('EL', 1), 'tl': ('TL', 1),
         'prise': ('Prise', 1), 'bund': ('Bund', 1), 'dose': ('Dose', 1), '': ('', 1)}


def number(value, minimum=Decimal('0.001'), maximum=Decimal('1000000')):
    return parse_decimal(value, minimum, maximum, 'Ungültige Menge', 'Menge außerhalb des erlaubten Bereichs')


def text(value, limit=200):
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError('Text fehlt oder ist zu lang')
    return value.strip()


def day(value):
    result = date.fromisoformat(value)
    if result.isoformat() != value:
        raise ValueError('Datum muss YYYY-MM-DD sein')
    return result


def monday(value):
    result = day(value)
    return (result - timedelta(days=result.weekday())).isoformat()


def validate_image(image):
    if not isinstance(image, str) or len(image) > 500 or (image and not (
        image.startswith('/local/')
        or re.fullmatch(r'/api/image/serve/[0-9a-f]{32}/original', image)
    )):
        raise ValueError('Bitte ein Bild hochladen oder ein vorhandenes lokales Rezeptbild verwenden')
    return image


def validate_recipe(raw, recipe_id=None):
    ingredients = raw.get('ingredients', [])
    steps = raw.get('steps', [])
    if not isinstance(ingredients, list) or len(ingredients) > 100:
        raise ValueError('Höchstens 100 Zutaten erlaubt')
    if not isinstance(steps, list) or len(steps) > 100:
        raise ValueError('Höchstens 100 Zubereitungsschritte erlaubt')
    cleaned = []
    for item in ingredients:
        unit = item.get('unit', '')
        if not isinstance(unit, str) or unit.lower().strip() not in UNITS:
            raise ValueError('Einheit: g, kg, ml, l, Stück, EL, TL, Prise, Bund, Dose oder leer')
        quantity = item.get('quantity')
        if quantity is None or quantity == '':
            if unit.strip():
                raise ValueError('Ohne Menge bitte auch die Einheit leer lassen')
            quantity = None
        else:
            quantity = str(number(quantity))
        cleaned.append({'name': text(item.get('name')), 'quantity': quantity,
                        'unit': unit.lower().strip()})
    image = validate_image(raw.get('image', ''))
    return {'id': recipe_id or uuid4().hex, 'name': text(raw.get('name')),
            'servings': str(number(raw.get('servings'), maximum=Decimal(100))),
            'ingredients': cleaned, 'steps': [text(s, 4000) for s in steps], 'image': image}


# One main category per recipe; free tags come on top.
CATEGORIES = ('Nudeln', 'Reis & Getreide', 'Kartoffeln', 'Suppe & Eintopf', 'Salat', 'Auflauf & Ofen',
              'Pfanne & Wok', 'Wraps, Burger & Brot', 'Frühstück', 'Süßes', 'Snacks & Beilagen')
MAX_TAGS = 12
QUICK_MINUTES = 30
# Meat and fish words in ingredient names (ASCII, as nutrition.key writes them). Matched inside
# compounds such as "Putenbrust" or "Rinderhack"; the exceptions keep "gehackt" and
# "Fleischtomate" vegetarian.
_MEAT = re.compile(r'fleisch|hack|hahnchen|huhn|huhner|chicken|pute|truthahn|rind|schwein|kalb|lamm|speck|'
                   r'bacon|schinken|salami|wurst|chorizo|kassler|doner|gyros|nugget|lachs|thunfisch|fisch|'
                   r'garnele|shrimp|scampi|krabbe|sardelle|hering|forelle|kabeljau|muschel|\bente\b|\bgans\b')
_NOT_MEAT = re.compile(r'\bgehack\w*|fleischtomate\w*|\b\w*rinde\b')


def clean_tags(category, tags):
    """Validate one recipe's category and free tags; returns (category, tags)."""
    if category in (None, ''):
        category = ''
    elif category not in CATEGORIES:
        raise ValueError('Unbekannte Kategorie')
    if tags is None:
        tags = []
    if not isinstance(tags, list) or len(tags) > MAX_TAGS:
        raise ValueError(f'Höchstens {MAX_TAGS} Tags pro Rezept')
    cleaned, seen = [], set()
    for tag in tags:
        if not isinstance(tag, str) or not tag.strip() or len(tag.strip()) > 30 or any(
                unicodedata.category(c).startswith('C') for c in tag):
            raise ValueError('Ein Tag darf 1 bis 30 Zeichen lang sein')
        tag = ' '.join(tag.split())
        if tag.casefold() not in seen:
            seen.add(tag.casefold())
            cleaned.append(tag)
    return category, cleaned


def apply_tags(recipe, payload, previous=None):
    """Take category and tags from the payload when given, else keep the previous ones."""
    previous = previous or {}
    category, tags = clean_tags(payload.get('category', previous.get('category')),
                                payload.get('tags', previous.get('tags')))
    set_optional(recipe, 'category', category)
    set_optional(recipe, 'tags', tags)


def is_meat(name, code=None):
    if code and code[0] in 'UVWT':  # BLS: meat, poultry, sausages, fish
        return True
    words = _NOT_MEAT.sub(' ', ingredient_key(name))
    return bool(_MEAT.search(words))


def auto_tags(recipe, ingredients=None):
    """Tags computed from the recipe itself: quick and vegetarian."""
    result = []
    if recipe.get('minutes') and recipe['minutes'] <= QUICK_MINUTES:
        result.append('schnell')
    counted = []
    for item in recipe.get('ingredients', []):
        entry = (ingredients or {}).get(ingredient_key(item['name']))
        if is_ignored(item['name'], entry):
            continue
        assignment = item.get('nutrition') or (entry or {}).get('nutrition') or {}
        counted.append(is_meat(item['name'], assignment.get('code')))
    if counted and not any(counted):
        result.append('vegetarisch')
    return result


def initial_state():
    return {'recipes': {}, 'plan': {}, 'completed': [], 'shopping_week': '', 'revision': 0, 'ingredients': {},
            'extras': []}


def meals_for(state, stamp):
    """Read both legacy single meals and ordered slots, retaining empty positions."""
    meals = state['plan'].get(stamp, [])
    return [meals] if isinstance(meals, dict) else meals


def normalize_state(state):
    """Upgrade on a copy; persist with the next successful transaction."""
    result = deepcopy(state)
    result['plan'] = {stamp: deepcopy(meals_for(state, stamp)) for stamp in state['plan']}
    result.setdefault('ingredients', {})
    result.setdefault('extras', [])
    return result


def set_ingredients(state, items):
    """Store household-wide nutrition and unit weights per ingredient name."""
    if not isinstance(items, list) or len(items) > 500:
        raise ValueError('Höchstens 500 Zutaten pro Speichervorgang')
    for raw in items:
        entry = validate_ingredient(raw)
        name_key = ingredient_key(raw['name'])
        if entry:
            state['ingredients'][name_key] = entry
        else:
            state['ingredients'].pop(name_key, None)


def keep_assignments(previous, ingredients):
    """Carry recipe-specific nutrition over to edited ingredient rows."""
    previous = list(previous)
    for item in ingredients:
        matched = next((old for old in previous if all(
            old[k] == item[k] for k in ('name', 'quantity', 'unit'))), None)
        if matched is None:
            same_name = [old for old in previous if old['name'] == item['name']]
            matched = same_name[0] if len(same_name) == 1 else None
        if matched is None:
            continue
        previous.remove(matched)
        if assignment := matched.get('nutrition'):
            assignment = dict(assignment)
            if any(matched[k] != item[k] for k in ('quantity', 'unit')):
                assignment.pop('grams', None)
            item['nutrition'] = assignment


def validate_prepared_meals(plan):
    """A prepared portion must point to an earlier cooking slot with enough food."""
    used = {}
    for stamp, meals in plan.items():
        for slot, meal in enumerate(meals):
            if not meal or 'prepared_from' not in meal:
                continue
            source = meal['prepared_from']
            source_date, source_slot = source['date'], source['slot']
            day(source_date)
            if type(source_slot) is not int or source_slot < 0 or (source_date, source_slot) >= (stamp, slot):
                raise ValueError('Wähle einen früheren Kochtag oder Platz.')
            batch = plan.get(source_date, [])
            cooking = batch[source_slot] if source_slot < len(batch) else None
            if not cooking or 'prepared_from' in cooking or cooking['recipe_id'] != meal['recipe_id']:
                raise ValueError('Der Kochtag gehört zu einem eingeplanten vorbereiteten Gericht.')
            key = source_date, source_slot
            used[key] = used.get(key, Decimal(0)) + Decimal(meal['servings'])
            available = Decimal(cooking.get('cook_servings', cooking['servings'])) - Decimal(cooking['servings'])
            if used[key] > available:
                raise ValueError('Der Kochtag hat nicht genug freie vorbereitete Portionen. Passe die Kochmenge an.')


def shopping_week(state, today):
    """The chosen shopping week until it has passed; then the current week."""
    chosen, current = state.get('shopping_week') or '', monday(today)
    return chosen if chosen >= current else current


def _uid(text):
    """Stable shopping-item id; the text contains the week, so ids are week-specific."""
    return sha256(text.encode()).hexdigest()[:24]


def shopping(state, today, week=None):
    week = week or shopping_week(state, today)
    totals = {}
    unspecified = {}
    with localcontext() as context:
        context.prec = 28
        for stamp in state['plan']:
            if monday(stamp) != week:
                continue
            for meal in meals_for(state, stamp):
                if meal and 'prepared_from' in meal:
                    continue
                recipe = state['recipes'].get(meal['recipe_id']) if meal else None
                if not recipe:
                    continue
                scale = Decimal(meal.get('cook_servings', meal['servings'])) / Decimal(recipe['servings'])
                for item in recipe['ingredients']:
                    if is_ingredient_section(item):
                        continue
                    name = unicodedata.normalize('NFKC', item['name']).casefold().strip()
                    if item['quantity'] is None:
                        unspecified.setdefault(name, item['name'])
                        continue
                    base, factor = UNITS[item['unit']]
                    key = (name, base)
                    entry = totals.setdefault(key, {'name': item['name'], 'unit': base, 'quantity': Decimal(0)})
                    entry['quantity'] += Decimal(item['quantity']) * factor * scale
    catalog = state.get('ingredients', {})
    def section(name):
        return section_for(name, ((catalog.get(ingredient_key(name)) or {}).get('nutrition') or {}).get('code'))
    result = []
    for key, item in sorted(totals.items()):
        # Three decimals are enough for household quantities. Identity changes with quantity.
        qty = item['quantity'].quantize(Decimal('0.001')).normalize()
        uid = _uid(f'{week}|{key!r}|{qty:f}')
        display_qty = format(qty, 'f').replace('.', ',')
        summary = f"{display_qty} {item['unit']} {item['name']}".replace('  ', ' ')
        result.append({'uid': uid, 'summary': summary, 'completed': uid in state['completed'],
                       'section': section(item['name'])})
    for name, display in sorted(unspecified.items()):
        key = _uid(f'{week}|unmeasured|{name}')
        amount = state.get('shopping_amounts', {}).get(key)
        if amount:
            qty = format(Decimal(amount['quantity']).normalize(), 'f')
            unit = UNITS[amount['unit']][0]
            summary = ' '.join(part for part in (qty.replace('.', ','), unit, display) if part)
            uid = _uid(f'{key}|{qty}|{unit}')
        else:
            uid, summary = key, f'{display} (Menge offen)'
        result.append({'uid': uid, 'summary': summary, 'completed': uid in state['completed'],
                       'amount_key': key, 'ingredient': display, 'amount': amount, 'section': section(display)})
    # Added by hand, e.g. marked as missing while cooking; they belong to one shopping week.
    for extra in state.get('extras', []):
        if extra['week'] == week:
            uid = _uid(f"{week}|extra|{extra['id']}")
            result.append({'uid': uid, 'summary': extra['text'], 'completed': uid in state['completed'],
                           'extra': extra['id'], 'section': section(extra['text'])})
    return result


def validate_minutes(minutes):
    if minutes is not None and (type(minutes) is not int or not 1 <= minutes <= 1440):
        raise ValueError('Zubereitungsdauer muss zwischen 1 und 1440 Minuten liegen')
    return minutes


def set_optional(record, field, value):
    """Store a value, or drop the field when the value is empty."""
    record.pop(field, None)
    if value not in (None, '', [], 0):
        record[field] = value


def _recipe(state, payload):
    recipe = state['recipes'].get(payload.get('id'))
    if recipe is None:
        raise ValueError('Rezept existiert nicht mehr')
    return recipe


def _same_rows(recipe, rows):
    if not recipe or not isinstance(rows, list) or len(rows) != len(recipe['ingredients']):
        raise ValueError('Die Zutatenliste hat sich geändert. Bitte neu laden.')


def _plan_place(stamp, slot, slots, message):
    day(stamp)
    if type(slot) is not int or not 0 <= slot < slots:
        raise ValueError(message)


# One function per change. Each gets a copy of the state to change in place.

def _save_recipe(state, payload, today, meals_per_day):
    rid = payload.get('id')
    if rid is not None and rid not in state['recipes']:
        raise ValueError('Rezept existiert nicht mehr')
    previous = state['recipes'].get(rid, {})
    recipe = validate_recipe(payload, rid)
    keep_assignments(previous.get('ingredients', []), recipe['ingredients'])
    set_optional(recipe, 'minutes', validate_minutes(payload.get('minutes', previous.get('minutes'))))
    for kept in ('favorite', 'note', 'rating', 'cooked_count', 'last_cooked'):
        if previous.get(kept):
            recipe[kept] = previous[kept]
    apply_tags(recipe, payload, previous)
    state['recipes'][recipe['id']] = recipe


def _set_nutrition(state, payload, today, meals_per_day):
    recipe = state['recipes'].get(payload['id'])
    assignments = payload['assignments']
    _same_rows(recipe, assignments)
    for item, raw in zip(recipe['ingredients'], assignments):
        set_optional(item, 'nutrition', validate_assignment(raw))


def _set_ingredients(state, payload, today, meals_per_day):
    set_ingredients(state, payload['items'])


def _save_amounts(state, payload, today, meals_per_day):
    recipe = state['recipes'].get(payload['id'])
    items = payload['items']
    _same_rows(recipe, items)
    checked = validate_recipe({**recipe, 'ingredients': [
        {'name': old['name'], 'quantity': new.get('quantity'), 'unit': new.get('unit', '')}
        for old, new in zip(recipe['ingredients'], items)]}, recipe['id'])['ingredients']
    keep_assignments(recipe['ingredients'], checked)
    for item, new in zip(checked, items):
        if new.get('use_list') is True:
            item.pop('nutrition', None)
    recipe['ingredients'] = checked
    set_ingredients(state, payload.get('ingredients', []))


def _set_tags(state, payload, today, meals_per_day):
    items = payload.get('items')
    if not isinstance(items, list) or not items or len(items) > 500:
        raise ValueError('Höchstens 500 Rezepte pro Speichervorgang')
    for item in items:
        recipe = _recipe(state, item if isinstance(item, dict) else {})
        apply_tags(recipe, item, dict(recipe))
        if 'minutes' in item:  # optional in the same bulk change; null removes it
            set_optional(recipe, 'minutes', validate_minutes(item['minutes']))


def _favorite(state, payload, today, meals_per_day):
    recipe = state['recipes'].get(payload['id'])
    if not recipe or type(payload.get('favorite')) is not bool:
        raise ValueError('Ungültiger Favorit')
    recipe['favorite'] = payload['favorite']


def _delete_recipe(state, payload, today, meals_per_day):
    rid = payload['id']
    if any(m and m['recipe_id'] == rid for meals in state['plan'].values() for m in meals):
        raise ValueError('Rezept ist noch eingeplant. Bitte zuerst aus dem Plan entfernen.')
    if rid not in state['recipes']:
        raise ValueError('Unbekanntes Rezept')
    del state['recipes'][rid]


def _set_meal(state, payload, today, meals_per_day):
    stamp = payload['date']
    meals = state['plan'].get(stamp, [])
    slot = payload.get('slot', 0)
    # Retain access to occupied slots when the configured count is reduced.
    _plan_place(stamp, slot, max(meals_per_day, len(meals)), 'Ungültiger Platz für ein Gericht')
    rid = payload.get('recipe_id')
    meal = None
    if rid is not None:
        if rid not in state['recipes']:
            raise ValueError('Unbekanntes Rezept')
        meal = {'recipe_id': rid, 'servings': str(number(payload['servings'], maximum=Decimal(100)))}
        old = meals[slot] if slot < len(meals) else None
        old = old if old and old['recipe_id'] == rid else {}
        prepared = payload.get('prepared_from', old.get('prepared_from'))
        cook = payload.get('cook_servings', old.get('cook_servings'))
        if prepared is not None:
            if not isinstance(prepared, dict) or cook is not None:
                raise ValueError('Wähle entweder Kochen oder vorbereitete Portionen.')
            meal['prepared_from'] = {'date': prepared['date'], 'slot': prepared['slot']}
        if cook is not None and cook != '':
            quantity = number(cook, minimum=Decimal(meal['servings']), maximum=Decimal(100))
            meal['cook_servings'] = str(quantity)
        if (old.get('cooked') and prepared is None and
                Decimal(old.get('cook_servings', old['servings'])) ==
                Decimal(meal.get('cook_servings', meal['servings']))):
            meal['cooked'] = True
    meals.extend([None] * (slot + 1 - len(meals)))
    meals[slot] = meal
    # Trim trailing gaps only; removing lunch must never move dinner.
    while meals and meals[-1] is None:
        meals.pop()
    if meals:
        state['plan'][stamp] = meals
    else:
        state['plan'].pop(stamp, None)
    leftover = payload.get('leftover')
    if leftover is not None:
        if not isinstance(leftover, dict) or not meal or 'prepared_from' in meal:
            raise ValueError('Reste können nur mit einem Kochtag eingeplant werden.')
        leftover_date, leftover_slot = leftover['date'], leftover['slot']
        _plan_place(leftover_date, leftover_slot, meals_per_day, 'Ungültiger Platz für die Reste.')
        if (leftover_date, leftover_slot) <= (stamp, slot):
            raise ValueError('Plane die Reste nach dem Kochtag ein.')
        target = state['plan'].setdefault(leftover_date, [])
        if leftover_slot < len(target) and target[leftover_slot] is not None:
            raise ValueError('Der Platz für die Reste ist schon belegt. Wähle einen freien Platz.')
        servings = number(leftover['servings'], maximum=Decimal(100))
        target.extend([None] * (leftover_slot + 1 - len(target)))
        target[leftover_slot] = {'recipe_id': rid, 'servings': str(servings),
                                 'prepared_from': {'date': stamp, 'slot': slot}}
    validate_prepared_meals(state['plan'])


def _plan_meals(state, payload, today, meals_per_day):
    """Several meals at once, e.g. accepted suggestions; only free places, all or nothing."""
    items = payload.get('items')
    if not isinstance(items, list) or not 1 <= len(items) <= 50:
        raise ValueError('Ungültige Vorschläge')
    for item in items:
        if not isinstance(item, dict) or item.get('recipe_id') is None:
            raise ValueError('Ungültige Vorschläge')
        meals = state['plan'].get(item.get('date'), [])
        slot = item.get('slot', 0)
        if type(slot) is int and 0 <= slot < len(meals) and meals[slot] is not None:
            raise ValueError('Ein Platz ist inzwischen belegt. Bitte die Vorschläge neu öffnen.')
        _set_meal(state, {k: item[k] for k in ('date', 'slot', 'recipe_id', 'servings') if k in item},
                  today, meals_per_day)


def _mark_cooked(state, payload, today, meals_per_day):
    stamp, slot = payload['date'], payload['slot']
    meals = state['plan'].get(stamp, [])
    _plan_place(stamp, slot, len(meals), 'Ungültiger Kochplatz.')
    meal = meals[slot]
    if not meal or 'prepared_from' in meal or type(payload.get('cooked')) is not bool:
        raise ValueError('Nur frisch geplante Gerichte können als gekocht markiert werden.')
    if payload['cooked'] and stamp > today:
        raise ValueError('Ein zukünftiger Kochtag kann noch nicht abgehakt werden.')
    set_optional(meal, 'cooked', payload['cooked'] or None)


def _shopping_week(state, payload, today, meals_per_day):
    state['shopping_week'] = monday(payload['date'])


def _shopping_amount(state, payload, today, meals_per_day):
    key = payload['key']
    if key not in {i.get('amount_key') for i in shopping(state, today) if i.get('amount_key')}:
        raise ValueError('Einkaufsposition existiert nicht mehr')
    amounts = state.setdefault('shopping_amounts', {})
    if payload.get('quantity') in (None, ''):
        amounts.pop(key, None)
    else:
        unit = payload.get('unit', '').strip().lower()
        if unit not in UNITS:
            raise ValueError('Unbekannte Einheit')
        amounts[key] = {'quantity': str(number(payload['quantity'])), 'unit': unit}


def _add_extra(state, payload, today, meals_per_day):
    extra_id, label = payload.get('id'), text(payload.get('text'))
    if not isinstance(extra_id, str) or not re.fullmatch(r'[0-9a-f]{32}', extra_id):
        raise ValueError('Ungültige Kennung')
    week = shopping_week(state, today)
    # Old weeks are gone from the list anyway; keep the stored list short.
    oldest = monday((day(today) - timedelta(days=56)).isoformat())
    state['extras'] = [e for e in state['extras'] if e['week'] >= oldest and e['id'] != extra_id]
    if sum(1 for e in state['extras'] if e['week'] == week) >= 100:
        raise ValueError('Höchstens 100 zusätzliche Einträge pro Woche')
    state['extras'].append({'id': extra_id, 'text': label, 'week': week})


def _remove_extra(state, payload, today, meals_per_day):
    before = len(state['extras'])
    state['extras'] = [e for e in state['extras'] if e['id'] != payload.get('id')]
    if len(state['extras']) == before:
        raise ValueError('Eintrag existiert nicht mehr')


def _recipe_feedback(state, payload, today, meals_per_day):
    recipe = _recipe(state, payload)
    if 'note' in payload:
        note = payload['note']
        if not isinstance(note, str) or len(note) > 2000:
            raise ValueError('Notiz ist zu lang')
        set_optional(recipe, 'note', note.strip())
    if 'rating' in payload:
        rating = payload['rating']
        if rating is not None and (type(rating) is not int or not 1 <= rating <= 5):
            raise ValueError('Bewertung von 1 bis 5 Sternen')
        set_optional(recipe, 'rating', rating)
    if 'image' in payload:
        recipe['image'] = validate_image(payload['image'])
    if payload.get('cooked') is True:
        recipe['cooked_count'] = recipe.get('cooked_count', 0) + 1
        recipe['last_cooked'] = today


def _complete(state, payload, today, meals_per_day):
    uid = payload['uid']
    if uid not in {i['uid'] for i in shopping(state, today)}:
        raise ValueError('Einkaufsposition existiert nicht mehr')
    if type(payload.get('completed')) is not bool:
        raise ValueError('completed muss true oder false sein')
    completed = set(state['completed'])
    if payload['completed']:
        completed.add(uid)
    else:
        completed.discard(uid)
    state['completed'] = sorted(completed)


OPERATIONS = {
    'save_recipe': _save_recipe, 'delete_recipe': _delete_recipe, 'set_meal': _set_meal,
    'shopping_week': _shopping_week, 'complete': _complete, 'favorite': _favorite,
    'shopping_amount': _shopping_amount, 'mark_cooked': _mark_cooked, 'set_nutrition': _set_nutrition,
    'set_ingredients': _set_ingredients, 'save_amounts': _save_amounts, 'set_tags': _set_tags,
    'add_extra': _add_extra, 'remove_extra': _remove_extra, 'recipe_feedback': _recipe_feedback,
    'plan_meals': _plan_meals,
}
# The last of these can be undone once, as long as nothing else changed in between.
UNDOABLE_OPERATIONS = {'set_meal', 'plan_meals', 'delete_recipe'}
NUTRITION_OPERATIONS = {'set_nutrition', 'set_ingredients', 'save_amounts'}


def _keep_checks(state, today):
    """Drop check marks of items that are gone. UIDs are week-specific; checks of the shown
    week and of every later planned week stay, so planning ahead cannot erase them. Past
    weeks are never shown again, so their checks are not kept."""
    first = monday(today)
    weeks = {shopping_week(state, today): {}}
    for stamp, meals in state['plan'].items():
        week = monday(stamp)
        if week >= first:
            weeks.setdefault(week, {})[stamp] = meals
    current_ids = {i['uid'] for week, plan in weeks.items()
                   for i in shopping({**state, 'plan': plan}, today, week)}
    state['completed'] = [uid for uid in state['completed'] if uid in current_ids]


def mutate(state, operation, payload, today, meals_per_day=1):
    """Apply one transaction to a copy. Caller persists before publishing."""
    apply = OPERATIONS.get(operation)
    if apply is None:
        raise ValueError('Unbekannte Aktion')
    result = normalize_state(state)
    apply(result, payload, today, meals_per_day)
    _keep_checks(result, today)
    result['revision'] += 1
    return result
