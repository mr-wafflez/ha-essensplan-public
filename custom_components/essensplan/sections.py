"""Supermarket sections for the shopping list, guessed from the ingredient name.

The words are matched in the ASCII form nutrition.key writes ("Hähnchen" -> "hahnchen"),
also inside compounds such as "Putenbrust". The order of the rules matters: "Paprikapulver"
is a spice before "Paprika" is a vegetable, canned tuna is a can before fish is fish.
A nutrition assignment helps only when no word matches.
"""
import re

from .nutrition import key

PRODUCE = 'Obst & Gemüse'
MEAT = 'Fleisch & Fisch'
CHILLED = 'Kühlregal'
BREAD = 'Brot & Backwaren'
PANTRY = 'Nudeln, Reis & Vorrat'
CANS = 'Konserven & Soßen'
SPICES = 'Gewürze & Öl'
FROZEN = 'Tiefkühl'
OTHER = 'Sonstiges'
# Order of the sections in the list, roughly the way through a supermarket.
SECTIONS = (PRODUCE, BREAD, MEAT, CHILLED, PANTRY, CANS, SPICES, FROZEN, OTHER)

_RULES = (
    (FROZEN, r'\btk\b|tiefkuhl|tiefgekuhl|gefror|fischstabchen|nugget|pommes|wokgemuse|rahmspinat|eiswurfel'),
    (SPICES, r'gewurz(?!gurke)|pulver|\bsalz|pfeffer|\bol\b|\w+ol\b|essig|balsamico|oregano|basilikum getrocknet|thymian|'
             r'rosmarin|zimt|kreuzkummel|kurkuma|muskat|chiliflocken|lorbeer|kraut\w* der provence|vanille|backpulver|'
             r'natron|hefe\b|bruhwurfel|gemusebruhe pulver|curry\b'),
    (CANS, r'\bdose|passiert|gehackte tomaten|stuckige tomaten|tomatenmark|kokosmilch|ketchup|\bsenf|mayo|pesto|'
           r'sosse|sauce|dressing|bruhe|\bfond\b|paste|kidney|kichererbsen|weisse bohnen|bohnen dose|mais\b|'
           r'thunfisch|gewurzgurke|oliven|kapern|apfelmus|honig|marmelade|ahornsirup|erdnussbutter|sirup'),
    (MEAT, r'fleisch|hack|hahnchen|huhn|chicken|pute|truthahn|\brind|schwein|kalb|lamm|speck|bacon|schinken|'
           r'salami|wurst|wurstchen|chorizo|kassler|doner|gyros|lachs|fisch|garnele|shrimp|scampi|krabbe|'
           r'forelle|kabeljau|muschel|\bente\b|filet|schnitzel|steak|frikadell'),
    (CHILLED, r'milch|sahne|schmand|creme fraiche|joghurt|quark|frischkase|\w*kase\b|kase\b|feta|mozzarella|parmesan|'
              r'gouda|halloumi|ricotta|mascarpone|butter|margarine|\beier?\b|\bei\b|tofu|teig\b|blatterteig|'
              r'gnocchi|spatzle|maultasche|tortellini|hummus|tzatziki|skyr'),
    (BREAD, r'brot|brotchen|toast|baguette|wrap|tortilla|fladen|ciabatta|croissant|burger bun|\bbuns?\b|croutons'),
    (PANTRY, r'nudel|spaghetti|penne|fusilli|lasagne|kritharaki|makkaroni|\breis\b|reis\b|couscous|bulgur|quinoa|'
             r'mehl|zucker|haferflocken|linsen|graupen|polenta|semmelbrosel|paniermehl|rostzwiebel|nusse|mandel|'
             r'walnuss|haselnuss|pinienkern|sesam|cashew|erdnuss|schokolade|kakao|rosine|chips|cornflakes|muesli|musli'),
    (PRODUCE, r'tomate|gurke|paprika|zwiebel|knoblauch|kartoffel|karotte|mohre|mohren|zucchini|aubergine|brokkoli|'
              r'blumenkohl|kohl|lauch|porree|sellerie|spinat|salat|rucola|feldsalat|champignon|pilz|avocado|'
              r'zitrone|limette|apfel|banane|beere|orange|mandarine|birne|trauben|mango|ananas|melone|kiwi|'
              r'ingwer|chili|peperoni|petersilie|schnittlauch|dill|koriander|minze|basilikum|kraut|radieschen|'
              r'fruhlingszwiebel|lauchzwiebel|kurbis|rote bete|spargel|bohnen|erbsen|mais|edamame|fenchel|'
              r'pastinake|suskartoffel|rhabarber|obst|gemuse'),
)
_COMPILED = tuple((section, re.compile(pattern)) for section, pattern in _RULES)
_NOT_MEAT = re.compile(r'fleischtomate\w*|\bgehack\w*')
# First letter of a code of the Bundeslebensmittelschlüssel, used only as a fallback.
_BLS = {'F': PRODUCE, 'G': PRODUCE, 'K': PRODUCE, 'B': BREAD, 'D': BREAD, 'C': PANTRY, 'H': PANTRY,
        'M': CHILLED, 'E': CHILLED, 'T': MEAT, 'U': MEAT, 'V': MEAT, 'W': MEAT, 'Q': SPICES, 'R': SPICES}


def section_for(name, code=None):
    words = key(name)
    for section, pattern in _COMPILED:
        text = _NOT_MEAT.sub(' ', words) if section == MEAT else words
        if pattern.search(text):
            return section
    return _BLS.get((code or ' ')[0], OTHER)
