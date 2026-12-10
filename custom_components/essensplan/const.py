DOMAIN = 'essensplan'
PLATFORMS = ['sensor', 'todo']
VERSION = '0.25.1'
CONF_NUTRITION_ENABLED = 'nutrition_enabled'
CONF_MEALS_PER_DAY = 'meals_per_day'
DEFAULT_MEALS_PER_DAY = 1
MAX_MEALS_PER_DAY = 6
CONF_SYNC_ENABLED = 'sync_enabled'
CONF_SYNC_TARGET = 'sync_target'
CONF_OFF_USER = 'off_user'
CONF_OFF_PASSWORD = 'off_password'
CONF_OFF_STAGING = 'off_staging'
CONF_COOK_NOTIFY = 'cook_notify'
CONF_MEAL_NAMES = 'meal_names'
MAX_MEAL_NAME = 30


def parse_meal_names(text):
    """'Mittag, Abend' -> ['Mittag', 'Abend']; None if a name is too long or there are too many."""
    names = [name.strip() for name in str(text or '').split(',')]
    while names and not names[-1]:
        names.pop()
    if len(names) > MAX_MEALS_PER_DAY or any(len(name) > MAX_MEAL_NAME for name in names):
        return None
    return names
