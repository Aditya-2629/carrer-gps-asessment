#!/usr/bin/env python3
"""
Python ATS Resume DOCX Generator — Career GPS Gold Standard
Generates a 100% valid, Harvard-compliant single-column ATS Word (.docx) document
using python-docx. Bullet bolding is ON, Alekya-benchmark style
(Aditya, 23 Dec 2026): the renderer bolds the connection words in
every bullet and the summary — tools/skills from the candidate's own
skills list, scale numbers, % results and key noun phrases — the
same way in every bullet, never random and never inside a yellow
placeholder. Model emphasisSpans/**markers** union with the
renderer spans. Density is retained: dense bullets and a fuller
evidenced categorized skills wall (market response over sparse
Claude-preferred trimming).
"""

import sys
import json
import os
import re
import tempfile
import docx
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_COLOR_INDEX
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

_LINK_KEYS = {'linkedin', 'github', 'gitlab', 'portfolio', 'website',
              'url', 'link', 'email', 'phone'}
_LINK_LIKE_RE = re.compile(
    r'@|://|www\.|mailto:|linkedin\.com|github\.com|gitlab\.com|'
    r'\b[\w-]+\.(?:com|io|dev|net|org|me|co|ai)/', re.I)

def _nonbreaking_hyphens(obj, _key=None):
    """Compound shabd line-break par hyphen se toot-te hain aur PDF
    text extraction unhe jod deta hai ("knowledge-transfer" ->
    "knowledgetransfer", Sahil with-prompt Claude test 23 Dec 2026
    IST) — ATS parser bhi aise hi padh sakta hai. Letter-hyphen-
    letter ko non-breaking hyphen (U+2011) karo: shabd poora agli
    line par jaata hai, extraction mein "knowledge-transfer" sahi
    padhta hai (pdftotext se verify). Email/URL wali string chhodo,
    date range (space wala) aur number range (2-3) waise ke waise.
    Five-critic link gate (23 Dec 2026 IST): "linkedin.com/in/
    sanjana-nalluru" mein na '@' hai na '://', isliye purana
    exemption miss hua aur href mein U+2011 chala gaya — display
    sahi, URI tooti hui. Ab link-like string aur link field
    (linkedin/github/url/email/phone key) dono exempt hain."""
    if isinstance(obj, str):
        if _key in _LINK_KEYS or _LINK_LIKE_RE.search(obj):
            return obj
        return re.sub(r'(?<=[A-Za-z])-(?=[A-Za-z])', '\u2011', obj)
    if isinstance(obj, list):
        return [_nonbreaking_hyphens(x, _key) for x in obj]
    if isinstance(obj, dict):
        return {k: _nonbreaking_hyphens(v, k) for k, v in obj.items()}
    return obj

# --- Five-critic renderer gates (23 Dec 2026 IST) ----------------
# (1) Link-annotation gate: har contact email/LinkedIn clickable
# annotation, URI ASCII-normalized, URI slug == display slug;
# na ho to render_report['linkGate'] mein fail/report. Bare label
# ("LinkedIn" bina URL) ka URL invent nahi hota, flag hota hai.
# (5) Contact/date normalization renderer-enforced: ek phone
# format, lowercase email, ek date separator (" - ").
def ascii_normalize_uri(url):
    s = str(url or '').strip()
    s = re.sub(r'[\u2010-\u2015\u2212]', '-', s)
    s = re.sub(r'\s+', '', s)
    return s

def _uri_slug(url):
    m = re.search(r'linkedin\.com/in/([^/?#]+)', ascii_normalize_uri(url), re.I)
    return m.group(1) if m else None

def normalize_phone(raw, location=''):
    s = str(raw or '').strip()
    if not s:
        return s
    ext = re.search(r'(?:ext\.?|x)\s*(\d{1,6})\s*$', s, re.I)
    suffix = f' x{ext.group(1)}' if ext else ''
    digits = re.sub(r'\D', '', s[:ext.start()] if ext else s)
    us_loc = bool(re.search(
        r'\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|'
        r'ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|'
        r'PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|USA|United States)\b',
        str(location or '')))
    if len(digits) == 11 and digits.startswith('1'):
        d = digits[1:]
        return f'+1 ({d[:3]}) {d[3:6]}-{d[6:]}{suffix}'
    if len(digits) == 10 and (s.startswith('+1') or us_loc or s.startswith('(')):
        return f'+1 ({digits[:3]}) {digits[3:6]}-{digits[6:]}{suffix}'
    if len(digits) == 12 and digits.startswith('91'):
        return f'+91 {digits[2:7]} {digits[7:]}{suffix}'
    if len(digits) == 10:
        return f'{digits[:3]}-{digits[3:6]}-{digits[6:]}{suffix}'
    return s

_MONTH_ABBR = {'january': 'Jan', 'february': 'Feb', 'march': 'Mar',
               'april': 'Apr', 'may': 'May', 'june': 'Jun', 'july': 'Jul',
               'august': 'Aug', 'september': 'Sep', 'sept': 'Sep',
               'october': 'Oct', 'november': 'Nov', 'december': 'Dec',
               'jan': 'Jan', 'feb': 'Feb', 'mar': 'Mar', 'apr': 'Apr',
               'jun': 'Jun', 'jul': 'Jul', 'aug': 'Aug', 'sep': 'Sep',
               'oct': 'Oct', 'nov': 'Nov', 'dec': 'Dec'}

def normalize_date_range(value):
    s = str(value or '').strip()
    if not s:
        return s
    s = re.sub(r'\b(0?[1-9]|1[0-2])/(\d{4})\b',
               lambda m: f"{['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][int(m.group(1)) - 1]} {m.group(2)}", s)
    s = re.sub(r'\b(January|February|March|April|May|June|July|August|September|Sept|October|November|December)\.?\s+(\d{4})\b',
               lambda m: f"{_MONTH_ABBR[m.group(1).lower()]} {m.group(2)}", s, flags=re.I)
    s = re.sub(r'\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\.?\s+(\d{4})\b',
               lambda m: f"{_MONTH_ABBR[m.group(1).lower()]} {m.group(2)}", s)
    s = re.sub(r'\s*[\u2013\u2014]\s*', ' - ', s)
    s = re.sub(r'(\d{4}|Present|Current)\s+to\s+(?=[A-Za-z]{3,9}\s+\d{4}|Present|Current|\d{4})',
               r'\1 - ', s, flags=re.I)
    s = re.sub(r'(\d{4})-([A-Za-z]{3,9}\s+\d{4}|Present)', r'\1 - \2', s)
    s = re.sub(r'\b(?:present|current)\b', 'Present', s, flags=re.I)
    return re.sub(r'\s{2,}', ' ', s).strip()

def decode_html_entities(s):
    if not s or not isinstance(s, str):
        return ""
    import html
    s = html.unescape(s)
    s = s.replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"').replace('&#39;', "'")
    return s.strip()

def clean_location(loc):
    if not loc or not isinstance(loc, str):
        return ""
    s = decode_html_entities(loc).strip()
    s = re.sub(r'^\s*\d+[\w\s.,#-]+?(?=[A-Z][a-zA-Z\s]+,\s*[A-Z]{2}\b)', '', s)
    s = re.sub(r'\b(?:apt|suite|ste|unit|bldg|floor|fl|rm)\s*#?\d+[\w-]*\s*,?', '', s, flags=re.I)
    s = re.sub(r'\s{2,}', ' ', s).strip()
    return s

def is_reference_noise(text):
    if not text or not isinstance(text, str):
        return False
    return bool(re.match(r'^\s*[-•*▪]?\s*references?\s+(?:are\s+)?available\s+(?:upon|on)\s+request[.!]?\s*$', text.strip(), re.I))

def clean_skill_name(s):
    if not s or not isinstance(s, str):
        return ""
    clean = decode_html_entities(s)
    clean = re.sub(r'\s*\((?:in[- ]?progress|planned|learning)\)', '', clean, flags=re.I).strip()
    return clean

# Acronym-safe casing (mirror of backend/services/skillCasing.js):
# titlecase must never produce "Dbt", "Bi & Reporting" or "Ai (Project)".
SKILL_ACRONYM_MAP = {
    'dbt': 'dbt', 'bi': 'BI', 'ai': 'AI', 'ml': 'ML', 'sql': 'SQL',
    'nosql': 'NoSQL', 'etl': 'ETL', 'elt': 'ELT', 'aws': 'AWS', 'gcp': 'GCP',
    'api': 'API', 'apis': 'APIs', 'rest': 'REST', 'ci': 'CI', 'cd': 'CD',
    'kpi': 'KPI', 'kpis': 'KPIs', 'dax': 'DAX', 'eda': 'EDA', 'uat': 'UAT',
    'erp': 'ERP', 'crm': 'CRM', 'sku': 'SKU', 'skus': 'SKUs', 'hipaa': 'HIPAA',
    'rag': 'RAG', 'llm': 'LLM', 'faiss': 'FAISS', 'jira': 'JIRA', 'vba': 'VBA',
    'seo': 'SEO', 'sem': 'SEM', 'html': 'HTML', 'css': 'CSS', 'ui': 'UI',
    'ux': 'UX', 'qa': 'QA', 'brd': 'BRD', 'frd': 'FRD', 'srs': 'SRS',
    'wms': 'WMS', 'tms': 'TMS', 'pandas': 'Pandas', 'numpy': 'NumPy',
    'scipy': 'SciPy', 'pyspark': 'PySpark', 'postgresql': 'PostgreSQL',
    'mysql': 'MySQL', 'snowflake': 'Snowflake', 'airflow': 'Airflow',
    'tableau': 'Tableau', 'excel': 'Excel', 'git': 'Git', 'github': 'GitHub',
    'gitlab': 'GitLab', 'streamlit': 'Streamlit', 'scikit-learn': 'Scikit-learn',
    'statsmodels': 'Statsmodels', 'matplotlib': 'Matplotlib',
    'seaborn': 'Seaborn', 'xlookup': 'XLOOKUP', 'athena': 'Athena',
    'redshift': 'Redshift', 's3': 'S3',
    'html5': 'HTML5', 'css3': 'CSS3', 'jwt': 'JWT', 'rbac': 'RBAC',
    'wcag': 'WCAG', 'jaws': 'JAWS', 'nvda': 'NVDA', 'tdd': 'TDD',
    'bdd': 'BDD', 'sdlc': 'SDLC', 'json': 'JSON', 'xml': 'XML',
    'rtm': 'RTM', 'hedis': 'HEDIS', 'fhir': 'FHIR', 'hl7': 'HL7',
    'edi': 'EDI', 'icd': 'ICD', 'icd-10': 'ICD-10', 'cpt': 'CPT',
    'hcpcs': 'HCPCS', 'drg': 'DRG', 'phi': 'PHI', 'pii': 'PII',
    'sas': 'SAS', 'pmpm': 'PMPM', 'r': 'R', 'c': 'C',
    # Alekya v2 critic mirror: Jsp/Ajax/Aria/Pytest/WCAG 2.1 Aa.
    'jsp': 'JSP', 'ajax': 'AJAX', 'aria': 'ARIA', 'pytest': 'pytest',
    'aa': 'AA', 'oauth': 'OAuth', 'websockets': 'WebSockets',
}
# Dotted brands titlecase splits at the dot ("React.Js", "Node.Js").
_DOTTED_BRANDS = [
    (r'\breact\.js\b', 'React.js'), (r'\bnode\.js\b', 'Node.js'),
    (r'\bnext\.js\b', 'Next.js'), (r'\bexpress\.js\b', 'Express.js'),
    (r'\bd3\.js\b', 'D3.js'), (r'\bvue\.js\b', 'Vue.js'),
    (r'\bangular\.js\b', 'Angular.js'), (r'\bnest\.js\b', 'Nest.js'),
    (r'\bnuxt\.js\b', 'Nuxt.js'), (r'\bsocket\.io\b', 'Socket.IO'),
    (r'(\d)\.X\b', r'\1.x'),
]
_MINOR_WORDS = {'and', 'or', 'of', 'the', 'for', 'in', 'on', 'to', 'with', 'via', 'by'}

def format_skill_title_case(skill_str):
    if not skill_str or not isinstance(skill_str, str):
        return ""
    def repl(m):
        word = m.group(0)
        low = word.lower()
        if low in SKILL_ACRONYM_MAP:
            return SKILL_ACRONYM_MAP[low]
        if '-' in word:
            parts = []
            for part in word.split('-'):
                pl = part.lower()
                if pl in SKILL_ACRONYM_MAP:
                    parts.append(SKILL_ACRONYM_MAP[pl])
                elif len(part) >= 2 and part == part.upper():
                    parts.append(part)
                elif any(c.isupper() for c in part[1:]):
                    parts.append(part)
                else:
                    parts.append(pl[:1].upper() + pl[1:])
            return '-'.join(parts)
        if len(word) >= 2 and word == word.upper():
            return word
        if any(c.isupper() for c in word[1:]):
            return word
        # Minor word sirf space ke baad chhota; slash ke baad nahi
        # ("As-Is/To-Be", "As-Is/to-Be" nahi — Sahil 7.5/10).
        if m.start() > 0 and skill_str[m.start() - 1] == ' ' \
                and low in _MINOR_WORDS:
            return low
        return low[:1].upper() + low[1:]
    cased = re.sub(r'[A-Za-z][A-Za-z0-9-]*', repl, skill_str)
    for pat, rep in _DOTTED_BRANDS:
        cased = re.sub(pat, rep, cased, flags=re.I)
    return cased

# --- Skill dedupe: richer entry wins -------------------------------------
# A bare duplicate next to its richer form reads as stuffing: "SQL" beside
# "SQL (CTEs, Window Functions)", "Excel" beside "Advanced Excel",
# "Agile" beside "Agile/Scrum", "Power BI" listed in two categories.
# Dedupe is GLOBAL across categories; the richer entry keeps its own
# category and position, the bare duplicate drops wherever it sat.
_SKILL_QUALIFIERS = {'advanced', 'expert', 'intermediate', 'basic',
                     'proficient', 'strong', 'extensive'}

def _skill_norm(name):
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9+#]+', ' ', name.lower())).strip()

def _skill_core(name):
    # Core identity: parenthetical detail and leading level qualifiers
    # do not make a different skill ("Advanced Excel" == "Excel (Pivot)").
    base = re.sub(r'\([^)]*\)', ' ', name)
    words = _skill_norm(base).split()
    while words and words[0] in _SKILL_QUALIFIERS:
        words.pop(0)
    return ' '.join(words)

def _is_bare_duplicate_of(a, b):
    """True when skill name `a` is covered by richer skill name `b`."""
    na, nb = _skill_norm(a), _skill_norm(b)
    if not na or na == nb:
        return na == nb and bool(na)
    # Dialect tools never cover the bare language: T-SQL beside SQL,
    # PL/SQL beside SQL (headline tool must stay in the wall).
    if na == 'sql' and nb in ('t sql', 'pl sql', 'mysql', 'postgresql', 'nosql'):
        return False
    if _skill_core(a) and _skill_core(a) == _skill_core(b):
        return len(a) < len(b)
    # Whole-phrase containment with word boundaries: "agile" inside
    # "agile scrum", "sql" inside "sql ctes window functions"; but never
    # "java" inside "javascript" or "sql" inside "nosql".
    # Distinct tools sharing a first token are NOT duplicates:
    # SQL beside SQL Server, Java beside Java Script frameworks —
    # containment eviction dropped SQL from its own skills row
    # (five-critic tod-phod, Groq live2). Only sub-skill detail
    # (parenthetical/qualifier words) counts as richer cover.
    if ' ' not in na and nb.startswith(na + ' '):
        rest = nb[len(na) + 1:].split()
        if rest and rest[0] in ('server', 'script', 'native', 'boot', 'cloud'):
            return False
    return bool(re.search(r'(?:^| )' + re.escape(na) + r'(?: |$)', nb))

def rich_dedupe_skill_entries(entries):
    """entries: [(category, formatted_name)] -> kept entries, order kept."""
    kept = []
    for cat, name in entries:
        if any(_is_bare_duplicate_of(name, other) for _, other in kept):
            continue
        # A later richer entry evicts an earlier bare one.
        kept = [(c, n) for c, n in kept if not _is_bare_duplicate_of(n, name)]
        kept.append((cat, name))
    return kept

def deduplicate_skills_list(items):
    entries = []
    for item in items or []:
        raw_name = item if isinstance(item, str) else (item.get('name') or item.get('keyword') or '')
        c = format_skill_title_case(clean_skill_name(raw_name))
        # Single-letter skills (R, C) are real skills — preserve them.
        if not c or (len(c) < 2 and c.upper() not in ('R', 'C')):
            continue
        entries.append((None, c))
    return [name for _, name in rich_dedupe_skill_entries(entries)]

_KNOWN_SKILL_CATEGORY_RULES = [
    (re.compile(r'^(process improvement|continuous improvement|lean|six sigma)$', re.I), r'tools|practices|process|operations', 'Tools & Practices'),
    (re.compile(r'^(statistics|statistical analysis|machine learning|predictive modeling|forecasting)$', re.I), r'^analytics$|statistics|analysis', 'Analytics'),
    (re.compile(r'^(data modeling|data modelling|dimensional modeling|star schema)$', re.I), r'data engineering|cloud|database', 'Data Engineering & Cloud'),
    (re.compile(r'^(data visualization|data visualisation|dashboarding|business intelligence)$', re.I), r'bi|reporting|visual', 'BI & Reporting'),
    (re.compile(r'^(generative ai|genai|large language models?|llms?)$', re.I), r'^ai\b|machine learning', 'AI (Project)'),
]

def _known_skill_category(name, existing_categories):
    """Place a known uncategorized woven label in its semantic category.
    Prevents a visible 'Additional Skills' JD-phrase catch-all when the
    pipeline appends confirmed labels as bare strings. Unknown skills
    return None and keep the old Additional Skills behaviour."""
    base = re.sub(r'\s*\(.*\)\s*$', '', str(name or '')).strip()
    for name_re, cat_re, fallback in _KNOWN_SKILL_CATEGORY_RULES:
        if name_re.match(base):
            matches = [c for c in existing_categories if c and re.search(cat_re, c, re.I)]
            return max(matches, key=len) if matches else fallback
    return None

def group_categorized_skills(skills_data):
    """Normalize dict OR [{name, category}] skills to [(category, [names])]
    with global rich dedupe. Uncategorized list -> [(None, [names])]."""
    entries = []
    if isinstance(skills_data, dict):
        for cat, items in skills_data.items():
            for item in (items if isinstance(items, list) else [items]):
                raw = item if isinstance(item, str) else (item.get('name') or item.get('keyword') or '')
                name = format_skill_title_case(clean_skill_name(raw))
                if name and not (len(name) < 2 and name.upper() not in ('R', 'C')):
                    entries.append((str(cat), name))
    elif isinstance(skills_data, list):
        any_categorized = any(
            isinstance(i, dict) and (i.get('category') or i.get('cat') or i.get('group'))
            for i in skills_data)
        for item in skills_data:
            if isinstance(item, dict):
                raw = item.get('name') or item.get('keyword') or ''
                cat = item.get('category') or item.get('cat') or item.get('group')
                cat = str(cat) if cat else ('Additional Skills' if any_categorized else None)
            else:
                raw = item
                cat = 'Additional Skills' if any_categorized else None
            name = format_skill_title_case(clean_skill_name(raw))
            if name and not (len(name) < 2 and name.upper() not in ('R', 'C')):
                entries.append((cat, name))
    existing_categories = [cat for cat, _ in entries if cat and cat != 'Additional Skills']
    entries = [
        ((_known_skill_category(name, existing_categories) or cat), name)
        if cat in (None, 'Additional Skills') else (cat, name)
        for cat, name in entries
    ]
    # Category sanity (mirror of skillCasing.normalizeCategorizedSkills):
    # statistics/experimentation skills never sit in an engineering bucket.
    _stats_re = re.compile(r'^(regression|a/b\b.*|hypothesis testing|statistical analysis|statistics|t-?tests?|anova|cohort analysis)$', re.I)
    _eng_re = re.compile(r'engineering|cloud|infrastructure|devops|backend|platform|testing|\bqa\b', re.I)
    _analytics_cat = next((c for c, _ in entries
                           if c and re.search(r'domain|analytics|statistics|analysis', c, re.I)), None)
    relocated = []
    for cat, name in entries:
        base = re.sub(r'\s*\(.*\)\s*$', '', name).strip()
        if cat and _eng_re.search(cat) and _stats_re.match(base):
            relocated.append((_analytics_cat or 'Statistics & Analytics', name))
        else:
            relocated.append((cat, name))
    entries = relocated
    groups = []
    by_cat = {}
    for cat, name in rich_dedupe_skill_entries(entries):
        if cat not in by_cat:
            by_cat[cat] = []
            groups.append((cat, by_cat[cat]))
        by_cat[cat].append(name)
    return [(cat, names) for cat, names in groups if names]

# --- Skills compaction (v7, Claude blind-test fix) -----------------------
# Seven category rows pushed experience down the page. Compact to at most
# four semantic rows, drop sub-skills already subsumed by a richer parent
# entry (Pivot Tables/XLOOKUP under Advanced Excel, bare Power Query under
# Power BI (DAX, Power Query)), and drop claims with no bullet anchor
# beyond definitions/dictionary work (Data Governance).
_SKILL_ROW_MERGES = [
    (re.compile(r'domain|analytics|statistics|analysis|data quality', re.I),
     'Supply Chain & Analytics'),
    (re.compile(r'programming|database|language', re.I),
     'Programming & Databases'),
    (re.compile(r'\bbi\b|reporting|engineering|cloud|visualization', re.I),
     'BI, Data Engineering & Cloud'),
    (re.compile(r'tool|practice|ai|project|methodolog', re.I),
     'Tools, Practices & AI'),
]
# Alekya-benchmark density (23 Dec 2026): sub-skills stay listed
# beside their parent (Pivot Tables/XLOOKUP beside Advanced Excel)
# — the categorized wall is a feature, not trimmed for sparseness.
_SUBSUMED_SKILLS = {}
# Guard change (Aditya, 23 Dec 2026 IST): candidate-claimed skill
# skills wall mein rahegi, bullet saboot na ho to bhi nahi giregi
# — wall hi recruiter-search gate hai (Inventory Management sabak).
# Saboot ki kami prep-doc verify list mein jaati hai
# (resumePlaceholders claimed_skill_proof). Sirf duplicate/basic
# filler trim JS polish mein barkarar hai.
_UNANCHORED_CLAIMS = set()

# --- Skills-wall trim (v8 / D) -------------------------------------------
# C's skills block was still a keyword wall (53 entries, ~860 chars):
# generic duplicates of a stronger neighbour (Manufacturing Analytics
# beside Supply Chain Analytics, Data Validation/Reconciliation beside
# Data Quality, Regression/EDA/Variance beside Statistics), chart-lib
# and subsumed entries (Matplotlib/Seaborn, Star Schema beside Data
# Modeling, ETL/ELT with no pipeline bullet naming it), and claims the
# final bullets no longer support (Streamlit after its bullet shrank).
# When the list is a wall (>24 entries) only bullet-supported,
# non-generic skills render; a short candidate list is untouched, so
# section preservation for normal resumes does not change. JD-demanded
# labels the bullets prove (the six woven labels, Requirements
# Gathering) are bullet-supported by construction and stay.
# Only claims with no evidence anywhere in the final resume drop
# (plus _UNANCHORED_CLAIMS). Evidenced skills the old trim removed
# (Manufacturing Analytics, ERP Data, Regression, EDA, SciPy,
# Statsmodels, Matplotlib/Seaborn, ETL/ELT, Star Schema, Pivot
# Tables/XLOOKUP/Power Query, Git/JIRA, Streamlit, Prompt
# Engineering, LLM APIs, KPI Development, Data Validation/
# Reconciliation) are restored to the wall — no invented skills,
# every restored entry is candidate-listed and bullet/summary/
# project-tech evidenced (see _SKILL_SUPPORT_ALIASES).
_GENERIC_OR_SUBSUMED_SKILLS = set()  # guard change: claimed NumPy/Variance bhi wall mein rahenge
_SKILL_SUPPORT_ALIASES = {
    'a/b & hypothesis testing': ('a/b test', 't-test', 'hypothesis'),
    'hypothesis testing': ('t-test', 'hypothesis'),
    # v10/F: abstract labels live in the skills row; bullet support
    # is the WORK evidence, not the literal label (forcing the label
    # into the bullet read as keyword stuffing in E testing).
    'process improvement': ('automated', 'automate', 'analyst hours',
                            'manual effort', 'freeing'),
    'data visualization': ('power bi dashboards', 'tableau dashboards',
                           'dashboards for', 'dashboards covering'),
    'statistics': ('regression', 'arima', 't-test',
                   'exponential smoothing'),
    'root-cause analysis': ('root cause',),
    'advanced excel': ('excel',),
    'agile/scrum': ('agile',),
    'supply chain analytics': ('supply chain',),
    'demand planning': ('demand', 'planning stakeholder'),
    'inventory management': ('inventory',),
    'data quality': ('data quality', 'data-quality', 'quality checks'),
    'forecasting': ('forecast',),
    'requirements gathering': ('requirements',),
    'manufacturing analytics': ('manufacturing',),
    'erp data': ('erp',),
    'data validation': ('validation', 'validated', 'validate'),
    'data reconciliation': ('reconciliation',),
    'regression': ('regression',),
    'eda': ('eda', 'explored performance'),
    'kpi development': ('kpis', 'kpi'),
    'etl/elt': ('pipelines', 'dbt', 'airflow', 'extract'),
    'star schema': ('star schema',),
    'llm apis': ('llm api', 'generative ai'),
    'prompt engineering': ('prompt engineering', 'grounding answers'),
}

def _skill_bullet_supported(name, bullet_text):
    base = re.sub(r'\s*\(.*\)\s*$', '', name).strip().lower()
    corpus = (bullet_text or '').lower()
    if not corpus:
        return True
    if base in corpus:
        return True
    for alias in _SKILL_SUPPORT_ALIASES.get(base, ()):
        if alias in corpus:
            return True
    # Parenthetical detail is evidence dressing; the head skill is the
    # claim ("SQL (CTEs, ...)" is supported by SQL in a bullet).
    head = base.split('(')[0].strip()
    if head and head in corpus:
        return True
    return False

def trim_skill_wall(groups, bullet_text=''):
    # Guard change (23 Dec 2026 IST): claimed skill bullet saboot
    # ke bina bhi wall mein rehti hai. Pehle generic-category
    # unsupported tool girta tha — woh niyam hata. Duplicate
    # dedupe rich_dedupe mein pehle hi ho chuka; basic filler
    # trim JS polish (BASIC_SKILLS, JD-demanded exception) mein hai.
    return [(cat, list(names)) for cat, names in groups if names]

def compact_skill_groups(groups, bullet_text=''):
    # Dense categorized wall (Alekya 101 / Sanjana 77 / Sahil 84 claimed
    # skills, four-real test 23 Dec 2026): candidate ki apni categories
    # preserve karo. Chaar generic row mein collapse karne se Frontend/
    # Backend/Healthcare jaise meaningful hisse ek giant row ban gaye aur
    # claimed keyword (Agile, Data Modeling) trim mein gir gaye — wall hi
    # recruiter-search gate hai, claimed keyword girana USP ke khilaf hai.
    # Sirf unanchored/generic duplicate drop hote hain.
    _total = sum(len(names) for _, names in groups)
    if _total > 60 and len(groups) >= 5:
        return [(cat, [n for n in names
                        if re.sub(r'\s*\(.*\)\s*$', '', n).strip().lower()
                        not in _UNANCHORED_CLAIMS
                        and re.sub(r'\s*\(.*\)\s*$', '', n).strip().lower()
                        not in _GENERIC_OR_SUBSUMED_SKILLS])
                for cat, names in groups if names]
    if len(groups) <= 4:
        # Candidate category labels are preserved when already compact;
        # canonical renaming only happens when merging 5+ rows to four.
        return trim_skill_wall([(cat, [n for n in names
                        if re.sub(r'\s*\(.*\)\s*$', '', n).strip().lower()
                        not in _UNANCHORED_CLAIMS])
                for cat, names in groups], bullet_text)
    present = {re.sub(r'\s*\(.*\)\s*$', '', n).strip().lower()
               for _, names in groups for n in names}
    # Trim on ORIGINAL categories first (domain keywords survive,
    # unsupported generic tools drop), then merge rows without
    # re-trimming under renamed generic row labels.
    groups = trim_skill_wall(groups, bullet_text)
    merged = []
    by_row = {}
    for cat, names in groups:
        # Unmatched categories fall back to the tools row instead
        # of forming a fifth row that the [:4] slice then drops
        # whole (Sanjana: Process Improvement sat in a dropped
        # Tools row). Four semantic rows is the cap; nothing
        # bullet-supported may vanish by row arithmetic.
        row = 'Tools, Practices & AI'
        if cat:
            for pat, label in _SKILL_ROW_MERGES:
                if pat.search(str(cat)):
                    row = label
                    break
        if row not in by_row:
            by_row[row] = []
            merged.append((row, by_row[row]))
        for name in names:
            base = re.sub(r'\s*\(.*\)\s*$', '', name).strip().lower()
            if base in _UNANCHORED_CLAIMS:
                continue
            parent = _SUBSUMED_SKILLS.get(base)
            if parent and parent in present:
                continue
            if name not in by_row[row]:
                by_row[row].append(name)
    # Row label must match the candidate's domain: 'Supply Chain &
    # Analytics' only when supply-chain skills are actually present,
    # otherwise a healthcare/finance candidate gets a wrong-domain row.
    out = []
    for cat, names in merged:
        if cat == 'Supply Chain & Analytics' and not any(
                'supply chain' in n.lower() or 'inventory' in n.lower()
                or 'demand planning' in n.lower() for n in names):
            cat = 'Domain & Analytics'
        out.append((cat, names))
    return [(cat, names) for cat, names in out if names][:4]

PLACEHOLDER_RE = re.compile(
    r'\[[^\]]*(?:\bX\b|ERP name|Intern/Part-time|disclosable|'
    r'dataset size|adopted:|runtime:|excess inventory:)[^\]]*\]')

# --- Bullet emphasis: ON, Alekya-benchmark style (23 Dec 2026) -----
# Benchmark pattern (Alekya resume, many interviews): bolding inside
# bullets on every connection word/phrase — skill/tool, scale,
# result chain ("WCAG 2.1 AA", "50+ legacy JSP pages", "95%+
# Lighthouse accessibility scores", "React/TypeScript", "40%") —
# repeated consistently bullet after bullet, dense bullets and a
# categorized skills wall retained. The renderer derives spans
# deterministically: (1) tools/skills from the candidate's own
# skills list + project tech stacks, (2) scale/%/range numbers with
# their unit nouns, (3) key noun phrases. Model emphasisSpans and
# **markers** union in. Spans never overlap a yellow placeholder.
# RESUME_BULLET_EMPHASIS_ENABLED=false is the only off switch.
BULLET_EMPHASIS_ENABLED = os.environ.get(
    'RESUME_BULLET_EMPHASIS_ENABLED', 'true').strip().lower() not in (
    '0', 'false', 'no', 'off')
EMPHASIS_MAX_SPANS_PER_BULLET = 2  # blind re-test: over-bold; few terms only
EMPHASIS_MAX_SPAN_CHARS = 60
EMPHASIS_MAX_BULLET_CHAR_RATIO = 0.18
EMPHASIS_MAX_SPANS_PER_DOC = 60

# WHY rule (Aditya): a bold span must answer a recruiter scan
# question — which standard, what scale, which tool, what result,
# for whom. Counts (Alekya ~4.3 spans/bullet, ~19% words) are
# measurement/sanity only, never a target or quota to force.
# Key phrases below are result objects / named systems / standards
# only; verbs and filler never bold.
_KEY_PHRASES = [
    'forecast accuracy', 'excess inventory', 'on-time delivery',
    'reporting errors', 'machine learning models',
    'generative AI', 'MIMIC-III', 'analyst hours',
    'ARIMA', 'exponential smoothing', 't-tests',
    'source-level validation', 'embeddings',
]
_SCALE_PATTERNS = [
    re.compile(r'\babout (?:a third|half)\b', re.I),
    re.compile(r'\b\d[\d,.]*\s*[-\u2013]\s*\d+\s+(?:[A-Za-z-]+\s+){0,1}?'
               r'(?:hours|extracts|users|orders|rows|reports)\b', re.I),
    re.compile(r'\b\d[\d,.]*[MK]\+?\s+(?:row\s+(?:transaction\s+)?)?'
               r'(?:tables|rows|records|users|orders)\b', re.I),
    re.compile(r'\b\d[\d,.]*\+?\s+(?:(?:analyst|source|operational|'
               r'business|bad|legacy|row|transaction|inventory|forecast|'
               r'delivery)\s+){0,2}?'
               r'(?:SKUs|KPIs|users|people|orders|rows|tables|systems|'
               r'anomalies|extracts|recommendations|hours|pages|'
               r'employees|queries|warehouses|reports|dashboards|'
               r'models|records|clients|teams)\b', re.I),
    re.compile(r'\b\d[\d,.]*\+?\s*%'),
    re.compile(r'\b\d[\d,.]*\+'),
]
# Alekya WHY chain wapas (Sanjana retest 6.5: 'Bold still
# highlights tool names rather than accomplishments' — sakht
# tool/number/standard niyam zyada door gaya). Bold = tool +
# metric/result phrase + standard/named system jahan connection
# banta hai. Result phrase poora bold ('reducing manual effort
# by 20%', '15% improvement in process efficiency', '95%
# accuracy'), filler/unimportant phrase ('recurring reporting',
# 'value-based care') aur akela verb kabhi nahi. Koi quota nahi.
_RESULT_PATTERNS = [
    re.compile(r'\b(?:reducing|cutting|lowering|improving|increasing|'
               r'raising|shortening|eliminating|freeing)\b[^,.;]{0,45}?'
               r'\d[\d,.]*\s*%', re.I),
    re.compile(r'\b\d[\d,.]*\s*%\s+(?:improvement|increase|reduction|'
               r'decrease|accuracy|efficiency)\b(?:\s+in\s+[a-z]+(?:\s+[a-z]+){0,2})?', re.I),
    re.compile(r'\b(?:approximately\s+|about\s+)?\d[\d,.]*\s*%\s+accuracy\b', re.I),
    re.compile(r'\b\d[\d,.]*%\+?\s+(?:[A-Za-z]+\s+){0,2}?'
               r'(?:scores|accuracy|efficiency|improvement)\b', re.I),
    re.compile(r'\b(?:accuracy|inventory|errors|effort|delivery)\s+'
               r'(?:improved|increased|reduced|down|up)\s+(?:by\s+)?\d[\d,.]*\s*%', re.I),
    re.compile(r'\b(?:reducing|cutting|shortening)\s+(?:[a-z]+\s+){0,3}?'
               r'(?:turnaround time|manual effort|reporting errors)\b', re.I),
]

def _emphasis_lexicon(resume_data):
    """Tools/skills the candidate claims: skills entries (base +
    parenthetical parts) and project tech stacks. Nothing invented."""
    terms = set()
    def add(raw):
        t = clean_skill_name(str(raw or '')).strip()
        if not t:
            return
        base = re.sub(r'\s*\(.*\)\s*$', '', t).strip()
        if len(base) >= 2:
            terms.add(base)
        m = re.search(r'\(([^)]*)\)', t)
        if m:
            for part in m.group(1).split(','):
                part = part.strip()
                if len(part) >= 2:
                    terms.add(part)
    skills = resume_data.get('skills')
    if isinstance(skills, dict):
        for items in skills.values():
            for item in (items if isinstance(items, list) else [items]):
                add(item if isinstance(item, str)
                    else (item.get('name') or item.get('keyword') or ''))
    elif isinstance(skills, list):
        for item in skills:
            add(item if isinstance(item, str)
                else (item.get('name') or item.get('keyword') or ''))
    for sec in ('projects',):
        for item in resume_data.get(sec) or []:
            for part in re.split(r'[\u2022|]', str(item.get('techStack') or '')):
                add(part)
    # Generic words that would bold half the page.
    terms -= {'Data', 'Analytics', 'Tools', 'AI (Project)'}
    # WHY rule sakht (Sanjana Claude 6/10: 'recurring reporting',
    # 'value-based care' bold scattered laga): bold sirf tool /
    # number / standard / named system. Generic activity/domain
    # phrase skills wall mein rahegi, bold nahi hogi.
    # Filler bold zero (Sahil baseline-ignore 7.5/10: 'heavy
    # bolding competes with itself' — 70% cut reject, WHY chain
    # barkarar, lekin generic activity phrase bold nahi hogi:
    # functional specifications / user stories / acceptance
    # criteria / test scenarios / stored procedures / data
    # dictionaries / clinical data jaisi phrase wall mein rahegi,
    # bold sirf tool/number/standard/result chain.
    _generic_bold = re.compile(
        r'reporting|analysis|management|communication|collaboration|'
        r'documentation|requirements|gathering|process|quality|'
        r'validation|reconciliation|governance|storytelling|'
        r'visualization|care$|operations|stakeholder|business|'
        r'development|extraction|transformation|modeling|design$|'
        r'testing|delivery|support|tracking|monitoring|'
        r'specifications?|user stor|acceptance criteria|scenarios?|'
        r'test cases?|stored procedures?|dictionaries|clinical|'
        r'window functions?|star schema|use cases?|traceability|'
        r'workflows?|guides?|sops?$|mapping|reviews?$|checks?$', re.I)
    _standards = {'HIPAA','PHI','HEDIS','ICD-10','CPT/HCPCS','DRG','PMPM',
                  'WCAG 2.1 AA','Section 508','EDI X12 837/835','HL7','FHIR',
                  'Medicaid','Medicare','Star Ratings','Risk Adjustment'}
    terms = {t for t in terms
             if t in _standards or not _generic_bold.search(t)}
    return sorted(terms, key=len, reverse=True)

def new_emphasis_state(lexicon=None):
    return {'seen': set(), 'rendered': [], 'lexicon': lexicon or []}

def _auto_emphasis_ranges(clean, lexicon):
    # (start, end, tier): tier 0 = scale/% result (bold first, a
    # result % must never lose its slot to a tool stack), tier 1 =
    # tool/skill/standard/named-system/method.
    ranges = []
    for pat in _RESULT_PATTERNS + _SCALE_PATTERNS:
        for m in pat.finditer(clean):
            ranges.append((m.start(), m.end(), 0))
    for term in list(lexicon or []) + _KEY_PHRASES:
        if not term:
            continue
        pat = re.compile(r'(?<![A-Za-z0-9])' + re.escape(term) +
                         r'(?![A-Za-z0-9])', re.I)
        for m in pat.finditer(clean):
            ranges.append((m.start(), m.end(), 1))
    return ranges

def select_emphasis_spans(text, spans, state):
    """Return (clean_text, [(start, end, span), ...] by position).
    Explicit emphasisSpans/**markers** union with renderer-derived
    connection-word spans (tools/skills, scale, % results, key
    phrases) so every bullet bolds the same way. Anti-overbold
    caps: max 2/bullet, each <=60 chars, together <=18% of bullet
    chars (% result phrase alone may exceed, then blocks rest),
    max 60/doc. JS primary renderer mirrors these caps.
    Same tool bolds again in later bullets (benchmark repeats).
    Placeholder brackets are never bolded."""
    clean = text
    candidates = list(spans) if isinstance(spans, list) else []
    if '**' in clean:
        marked = re.findall(r'\*\*(.+?)\*\*', clean)
        clean = re.sub(r'\*\*(.+?)\*\*', r'\1', clean).replace('**', '')
        candidates = candidates + marked
    if not BULLET_EMPHASIS_ENABLED:
        return clean, []
    ranges = _auto_emphasis_ranges(clean, state.get('lexicon'))
    for raw in candidates:
        span = str(raw.get('text') or raw.get('span') or '').strip() \
            if isinstance(raw, dict) else str(raw or '').strip()
        if not span or len(span) > EMPHASIS_MAX_SPAN_CHARS:
            continue
        start = clean.find(span)
        if start < 0:
            continue
        # Code validates TYPE only: explicit/model span must carry a
        # tool/skill, scale/%, standard or named-system token.
        low = span.lower()
        typed = bool(re.search(r'\d|%', span)) or any(
            t.lower() in low for t in (state.get('lexicon') or [])) or any(
            k.lower() in low for k in _KEY_PHRASES)
        if typed:
            ranges.append((start, start + len(span), 0))
    ph_ranges = [(m.start(), m.end()) for m in PLACEHOLDER_RE.finditer(clean)]
    # Longest first so "15 analyst hours" beats "15+", "Power BI
    # (DAX, Power Query)" parts do not fragment a longer phrase.
    # Round7 why-rule mirror of JS: bare %/number sorts last, bolds
    # only when alone in the bullet; same exact span max 2/doc.
    def _is_bare(s, e):
        return bool(re.fullmatch(r'[\d,.]+\s*[%+]?', clean[s:e].strip()))
    ranges = sorted(set(ranges), key=lambda r: (r[2], _is_bare(r[0], r[1]), -(r[1] - r[0]), r[0]))
    budget = int(len(clean) * EMPHASIS_MAX_BULLET_CHAR_RATIO)
    accepted = []
    used = 0
    for start, end, _tier in ranges:
        _is_result = _tier == 0 and '%' in clean[start:end] and end - start > 10
        if _is_bare(start, end) and len(accepted) >= 1:
            continue
        if len(state['rendered']) + len(accepted) >= 24 \
                and not re.search(r'\s', clean[start:end].strip()):
            continue
        _low = clean[start:end].strip().lower()
        _same = sum(1 for s in state['rendered'] if s.strip().lower() == _low) \
            + sum(1 for _a, _b, _s in accepted if _s.strip().lower() == _low)
        if _same >= 2:
            continue
        if len(accepted) >= EMPHASIS_MAX_SPANS_PER_BULLET:
            break
        if len(state['rendered']) + len(accepted) >= EMPHASIS_MAX_SPANS_PER_DOC:
            break
        if end - start > EMPHASIS_MAX_SPAN_CHARS or end <= start:
            continue
        if any(start < e and end > s for s, e, _ in accepted):
            continue
        if any(start < e and end > s for s, e in ph_ranges):
            continue
        _limit = int(len(clean) * 0.55) if _is_result else budget
        if used + (end - start) > _limit:
            continue
        accepted.append((start, end, clean[start:end]))
        used += end - start
    accepted.sort(key=lambda t: t[0])
    for _, _, span in accepted:
        state['seen'].add(span.lower())
        state['rendered'].append(span)
    return clean, accepted

# --- Candidate-review placeholders (v9 / E, reworked v10 / F) ----------
# Bracketed placeholders ("[forecast accuracy: X% to Y% over period]",
# "[ERP name]", "[Intern/Part-time if applicable]") mark candidate
# facts the pipeline must not invent. They render with a REAL yellow
# highlight (run font.highlight_color) so the candidate instantly
# sees what to fill; verified to survive LibreOffice DOCX->PDF
# conversion, so no shading workaround is needed. The highlight is
# itself the warning that this copy must never be sent unfilled.
def add_runs_with_placeholders(p, text, font_size=10, bold=False, italic=False,
                               highlighted=None):
    """Add text as runs, yellow-highlighting every X placeholder."""
    pos = 0
    for m in PLACEHOLDER_RE.finditer(text or ''):
        if m.start() > pos:
            r = p.add_run(text[pos:m.start()])
            r.font.name = 'Times New Roman'
            r.font.size = Pt(font_size)
            if bold:
                r.font.bold = True
            if italic:
                r.font.italic = True
        r = p.add_run(m.group(0))
        r.font.name = 'Times New Roman'
        r.font.size = Pt(font_size)
        if bold:
            r.font.bold = True
        if italic:
            r.font.italic = True
        r.font.highlight_color = WD_COLOR_INDEX.YELLOW
        if highlighted is not None:
            highlighted.append(m.group(0))
        pos = m.end()
    if pos < len(text or ''):
        r = p.add_run(text[pos:])
        r.font.name = 'Times New Roman'
        r.font.size = Pt(font_size)
        if bold:
            r.font.bold = True
        if italic:
            r.font.italic = True

def add_bullet_with_emphasis(p, bullet, font_size=10, emphasis_state=None,
                             highlighted=None):
    if isinstance(bullet, dict):
        text = bullet.get('text') or ''
        spans = bullet.get('emphasisSpans')
    else:
        text, spans = bullet or '', None
    text = decode_html_entities(text).replace('{{', '').replace('}}', '').strip()
    if not text:
        return
    state = emphasis_state if emphasis_state is not None else new_emphasis_state()
    clean, accepted = select_emphasis_spans(text, spans, state)

    def _run(txt, bold=False):
        if not txt:
            return
        add_runs_with_placeholders(p, txt, font_size=font_size, bold=bold,
                                   highlighted=highlighted)

    if not accepted:
        _run(clean)
        return
    last_idx = 0
    for start, end, _ in accepted:
        _run(clean[last_idx:start])
        _run(clean[start:end], bold=True)
        last_idx = end
    _run(clean[last_idx:])

# Back-compat alias: old name, new contract (span-only, no regex bolding).
add_bullet_with_bolding = add_bullet_with_emphasis

def build_docx_from_json(resume_data, output_path):
    resume_data = _nonbreaking_hyphens(resume_data)
    doc = docx.Document()
    render_report = {
        'experienceBulletsRendered': 0, 'experienceBulletsCut': 0,
        'projectBulletsRendered': 0, 'projectBulletsCut': 0,
        'contactRendered': False, 'headlineRendered': '',
        'contactLinks': [],  # clickable hrefs rendered (Aditya, 23 Dec 2026)
        'contactDisplay': [],  # contact line display parts
        'linkGate': {'ok': True, 'issues': []},  # five-critic gate
        'sectionOrder': [],
        # Bullet emphasis actually rendered (headings/labels excluded):
        # count + the span texts, so admin can see bolding stayed sparse.
        'boldSpansRendered': 0, 'boldSpans': [],
        'bulletEmphasisEnabled': BULLET_EMPHASIS_ENABLED,
        # Blind re-test audits: project text = body size, cert heading.
        'projectBulletFontSize': 10, 'bodyFontSize': 10,
        'certificationsHeading': None,
        # Candidate-review X placeholders actually highlighted.
        'placeholdersHighlighted': [],
    }
    highlighted_placeholders = render_report['placeholdersHighlighted']
    emphasis_state = new_emphasis_state(_emphasis_lexicon(resume_data))

    # Page Margins: 0.5 inch margins for ATS 1-page fit
    for s in doc.sections:
        s.top_margin = Inches(0.375)
        s.bottom_margin = Inches(0.375)
        s.left_margin = Inches(0.45)
        s.right_margin = Inches(0.45)
        s.page_width = Inches(8.5)
        s.page_height = Inches(11.0)

    # Page-balance spacing (ChatGPT 8.2): locked section order, no
    # content cut; caller may widen spacing when page 2 is half
    # empty. Defaults preserve the original dense layout.
    _pb = resume_data.get('page_balance') if isinstance(resume_data.get('page_balance'), dict) else {}
    _line_spacing = min(1.25, max(1.0, float(_pb.get('line_spacing', 1.10))))
    _space_scale = min(2.2, max(1.0, float(_pb.get('space_scale', 1.0))))
    render_report['pageBalance'] = {'line_spacing': _line_spacing, 'space_scale': _space_scale,
                                    'profile': _pb.get('name', 'default')}

    def add_p(space_before=0, space_after=0, align=WD_ALIGN_PARAGRAPH.LEFT):
        p = doc.add_paragraph()
        p.alignment = align
        p.paragraph_format.space_before = Pt(space_before * _space_scale)
        p.paragraph_format.space_after = Pt(space_after * _space_scale)
        p.paragraph_format.line_spacing = _line_spacing
        return p

    def add_hyperlink(p, text, url, size=9.5):
        # Real w:hyperlink with external rel -> soffice/PDF keeps a
        # clickable /URI annotation, not just link-looking text
        # (Aditya, 23 Dec 2026: jo link hai wo clickable chahiye).
        # Five-critic link gate: URI hamesha ASCII-normalized
        # (U+2011 jaisa character href mein kabhi nahi), display
        # slug bhi ASCII taaki URI slug == display slug.
        url = ascii_normalize_uri(url)
        if re.search(r'linkedin\.com/in/|github\.com/', str(text), re.I):
            text = ascii_normalize_uri(text)
        if re.search(r'[^\x00-\x7F]', url):
            render_report['linkGate']['issues'].append(
                f'non-ASCII URI annotation: {url}')
        r_id = p.part.relate_to(
            url, docx.opc.constants.RELATIONSHIP_TYPE.HYPERLINK,
            is_external=True)
        link = OxmlElement('w:hyperlink')
        link.set(qn('r:id'), r_id)
        run = OxmlElement('w:r')
        rPr = OxmlElement('w:rPr')
        rFonts = OxmlElement('w:rFonts')
        rFonts.set(qn('w:ascii'), 'Times New Roman')
        rFonts.set(qn('w:hAnsi'), 'Times New Roman')
        rPr.append(rFonts)
        sz = OxmlElement('w:sz'); sz.set(qn('w:val'), str(int(size * 2)))
        rPr.append(sz)
        color = OxmlElement('w:color'); color.set(qn('w:val'), '0563C1')
        rPr.append(color)
        u = OxmlElement('w:u'); u.set(qn('w:val'), 'single')
        rPr.append(u)
        run.append(rPr)
        t = OxmlElement('w:t'); t.text = text
        t.set(qn('xml:space'), 'preserve')
        run.append(t)
        link.append(run)
        p._p.append(link)
        return link

    def add_header(title):
        p = add_p(space_before=10, space_after=4)
        # Section heading kabhi page ke foot par akeli na bache
        # (K new-chat review: TECHNICAL SKILLS page1 foot par stranded,
        # content page2) — heading agle paragraph ke saath bandhi rahe.
        p.paragraph_format.keep_with_next = True
        p.paragraph_format.keep_together = True
        p.paragraph_format.widow_control = True
        pPr = p._p.get_or_add_pPr()
        pBdr = OxmlElement('w:pBdr')
        bottom = OxmlElement('w:bottom')
        bottom.set(qn('w:val'), 'single')
        bottom.set(qn('w:sz'), '4')
        bottom.set(qn('w:space'), '1')
        bottom.set(qn('w:color'), '1F3A5F')
        pBdr.append(bottom)
        pPr.append(pBdr)

        r = p.add_run(title.upper())
        r.font.name = 'Times New Roman'
        r.font.size = Pt(10.5)
        r.font.bold = True
        r.font.color.rgb = RGBColor(0x00, 0x00, 0x00)
        return p

    # 1. Header: Candidate Name, Title, Contact
    _cand0 = resume_data.get('candidate') if isinstance(resume_data.get('candidate'), dict) else {}
    _header0 = resume_data.get('header')[0] if isinstance(resume_data.get('header'), list) and resume_data.get('header') else ''
    name = decode_html_entities(resume_data.get('candidate_name') or resume_data.get('name')
                                or _cand0.get('name') or _header0 or 'Candidate Name')
    p_name = add_p(space_after=1.5, align=WD_ALIGN_PARAGRAPH.CENTER)
    r_name = p_name.add_run(name.upper())
    r_name.font.name = 'Times New Roman'
    r_name.font.size = Pt(18)
    r_name.font.bold = True

    role_title = decode_html_entities(resume_data.get('target_role') or resume_data.get('role') or '')
    # Headline preservation: the candidate's own headline carries domain +
    # tool keywords ("Data Analyst | Supply Chain Analytics | SQL | ...").
    # Rendering only target_role ("DATA ANALYST") threw those keywords away
    # (reality-test critic, 22 Dec 2026). Prefer the richer headline from
    # any shape the pipeline produces; fall back to target_role.
    _candidate = resume_data.get('candidate') if isinstance(resume_data.get('candidate'), dict) else {}
    headline = decode_html_entities(
        resume_data.get('headline') or _candidate.get('headline') or
        resume_data.get('originalHeadline') or '')
    # A bare role headline ("Data Analyst") must not shadow the richer
    # pipe headline sitting in the header lines. But a rich pipe
    # headline is the polished one — a longer stale header line must
    # not resurrect segments polish dropped (wrap/unproven tool/old
    # domain; tod-phod 23 Dec 2026: fintech headline, healthcare
    # header line printed). Dropped words stay in bullet/skills wall,
    # so coverage does not fall (USP guard).
    if '|' not in headline and isinstance(resume_data.get('header'), list):
        for _line in resume_data['header']:
            _t = decode_html_entities(_line if isinstance(_line, str) else '')
            if (_t and '|' in _t and '@' not in _t
                    and not re.search(r'\d{3}[-. ]\d{3}', _t)
                    and len(_t) > len(headline)):
                headline = _t
    subtitle = headline if (headline and len(headline) > len(role_title)) else role_title
    if subtitle:
        p_sub = add_p(space_after=2, align=WD_ALIGN_PARAGRAPH.CENTER)
        r_sub = p_sub.add_run(format_skill_title_case(subtitle).upper())
        r_sub.font.name = 'Times New Roman'
        r_sub.font.size = Pt(10)
        r_sub.font.bold = True

    # Contact parts are (display_text, href_or_None): links render as
    # REAL hyperlinks (clickable in PDF), bare labels the candidate
    # gave ("LinkedIn" with no URL on the page) are preserved as-is
    # and never dropped or expanded into an invented URL
    # (Aditya pakda Sanjana ka LinkedIn gira, 23 Dec 2026).
    contact_parts = []
    _contact = {}
    for _src in (_candidate.get('contact'), resume_data.get('contact')):
        if isinstance(_src, dict):
            for _k, _v in _src.items():
                if _v and not _contact.get(_k):
                    _contact[_k] = _v
    def _contact_field(key):
        return decode_html_entities(
            resume_data.get(key) or _contact.get(key) or _candidate.get(key) or '')
    location = clean_location(_contact_field('location'))
    # Renderer-enforced normalization (five-critic): ek phone
    # format, lowercase email — JSON polish bypass ho tab bhi.
    phone = normalize_phone(_contact_field('phone'), location)
    email = _contact_field('email').strip().lower()
    linkedin = _contact_field('linkedin')
    github = _contact_field('github')
    portfolio = decode_html_entities(
        resume_data.get('portfolio') or resume_data.get('website') or
        _contact.get('portfolio') or _contact.get('website') or '')

    _generic_labels = {'linkedin': 'LinkedIn', 'github': 'GitHub',
                       'gitlab': 'GitLab', 'portfolio': 'Portfolio',
                       'website': 'Website', 'kaggle': 'Kaggle',
                       'leetcode': 'LeetCode', 'profile': 'Profile',
                       'link': 'Link'}
    def _is_generic_link(value):
        v = (value or '').strip().lower()
        if v in _generic_labels:
            return True
        if re.search(r'linkedin\.com/in/(?:linkedin|profile|user|username|name)/?$', v):
            return True
        if re.search(r'github\.com/(?:github|profile|user|username)/?$', v):
            return True
        return False
    contact_link_keys = set()
    def _link_key(value):
        return re.sub(r'^https?://(?:www\.)?', '', (value or '').strip().lower()).rstrip('/')

    # Recover link fields the contact dict lost: header line segments
    # ("Dallas, TX | phone | email | LinkedIn") and the links list.
    _header_segments = []
    if isinstance(resume_data.get('header'), list):
        for _line in resume_data['header']:
            if isinstance(_line, str) and ('@' in _line or '|' in _line):
                _header_segments += [seg.strip() for seg in _line.split('|')]
    _link_entries = []
    for _item in resume_data.get('links') or []:
        if isinstance(_item, str):
            _link_entries.append(('', _item.strip()))
        elif isinstance(_item, dict):
            _link_entries.append((
                decode_html_entities(_item.get('label') or _item.get('name') or ''),
                decode_html_entities(_item.get('url') or _item.get('link') or '')))
    def _recover(field_value, domain, label):
        if field_value:
            return field_value
        for _seg in _header_segments:
            if domain and domain in _seg.lower():
                return _seg
        for _lab, _url in _link_entries:
            if _url and domain and domain in _url.lower():
                return f'[{_lab}]({_url})' if _lab and _lab.lower() in _generic_labels else _url
        for _seg in _header_segments:
            if _seg.lower() == label.lower():
                return _seg
        for _lab, _url in _link_entries:
            if _lab.lower() == label.lower():
                return f'[{_lab}]({_url})' if _url else _lab
        return ''
    linkedin = _recover(linkedin, 'linkedin.com', 'LinkedIn')
    github = _recover(github, 'github.com', 'GitHub')
    portfolio = _recover(portfolio, '', 'Portfolio')
    if not portfolio:
        for _lab, _url in _link_entries:
            if _url and 'linkedin.com' not in _url.lower() and 'github.com' not in _url.lower() and '@' not in _url:
                portfolio = f'[{_lab}]({_url})' if _lab else _url
                break

    # FIXED contact order (Aditya 27 Dec 2026): location > mobile >
    # email > LinkedIn > GitHub > portfolio. Candidate kisi bhi order
    # mein de, output hamesha isi order mein; missing item skip,
    # invent nahi. JS mirror: contactHeader27Dec.js.
    contact_kinds = []
    if location:
        contact_parts.append((location, None)); contact_kinds.append('location')
    if phone:
        contact_parts.append((phone, None)); contact_kinds.append('phone')
    if email:
        contact_parts.append((email, f'mailto:{email}')); contact_kinds.append('email')

    def _add_link_part(value, domain, label, handle_prefix, kind):
        if not value:
            return
        md = re.fullmatch(r'\[([^\]]+)\]\(([^)]+)\)', value.strip())
        if md:  # [LinkedIn](https://...) -> label text, real href
            disp, href = md.group(1).strip(), ascii_normalize_uri(md.group(2).strip())
            if not re.match(r'https?://', href):
                href = 'https://' + href.lstrip('/')
            if disp.lower() in ('portfolio', 'website', 'github', 'linkedin'):
                # URL hi pehchan hai, shabd ke peeche mat chhupao
                # (Claude 27 Dec: header mein sirf "GitHub" tha)
                disp = re.sub(r'^https?://(?:www\.)?', '', href).rstrip('/')
            contact_parts.append((disp, href)); contact_kinds.append(kind)
            contact_link_keys.add(_link_key(href)); contact_link_keys.add(disp.lower())
            return
        if _is_generic_link(value):  # bare shabd: jaisa diya waisa rakho
            disp = _generic_labels.get(value.strip().lower(), value.strip())
            contact_parts.append((disp, None)); contact_kinds.append(kind)
            contact_link_keys.add(disp.lower())
            return
        clean = ascii_normalize_uri(
            re.sub(r'^https?://(?:www\.)?', '', value.strip()).rstrip('/'))
        if domain and not clean.startswith(domain):
            handle = clean.replace('@', '').lstrip('/')
            if re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{1,}', handle) and handle.lower() not in _generic_labels:
                clean = f'{handle_prefix}{handle}'
            else:  # samajh na aaye to bhi girao mat, jaisa hai waisa
                contact_parts.append((value.strip(), None)); contact_kinds.append(kind)
                contact_link_keys.add(value.strip().lower())
                return
        contact_parts.append((clean, 'https://' + clean)); contact_kinds.append(kind)
        contact_link_keys.add(_link_key(clean))

    _add_link_part(linkedin, 'linkedin.com', 'LinkedIn', 'linkedin.com/in/', 'linkedin')
    _add_link_part(github, 'github.com', 'GitHub', 'github.com/', 'github')
    _add_link_part(portfolio, '', 'Portfolio', '', 'portfolio')

    render_report['contactRendered'] = bool(contact_parts)
    render_report['headlineRendered'] = subtitle
    render_report['contactLinks'] = [ascii_normalize_uri(href)
                                     for _t, href in contact_parts if href]
    render_report['contactDisplay'] = [t for t, _h in contact_parts]
    # Link-annotation gate: email/LinkedIn clickable hai ya nahi,
    # URI ASCII hai ya nahi, URI slug == display slug hai ya nahi.
    _gate_issues = render_report['linkGate']['issues']
    _hrefs = render_report['contactLinks']
    if email and f'mailto:{email}' not in _hrefs:
        _gate_issues.append(f'email clickable annotation nahi bana: {email}')
    _li_slug = _uri_slug(linkedin)
    if linkedin and _li_slug:
        if not any(_uri_slug(h) == _li_slug for h in _hrefs):
            _gate_issues.append(
                f'LinkedIn clickable annotation nahi bana ya slug mismatch: {linkedin}')
        for _disp, _href in contact_parts:
            if _href and _uri_slug(_href) and 'linkedin.com/in/' in _disp:
                if _uri_slug(_disp) != _uri_slug(_href):
                    _gate_issues.append(
                        f'URI slug "{_uri_slug(_href)}" != display slug "{_uri_slug(_disp)}"')
    elif linkedin and re.fullmatch(r'linkedin', linkedin.strip(), re.I):
        _gate_issues.append(
            'LinkedIn sirf bare label hai, URL nahi — clickable '
            'annotation ban hi nahi sakta (URL invent nahi hoga)')
    for _href in _hrefs:
        if re.search(r'[^\x00-\x7F]', _href):
            _gate_issues.append(f'non-ASCII URI: {_href}')
    # Ek-line gate (27 Dec): lamba header font ghata kar ek line mein,
    # mobile neeche kabhi na gire. Naap JS mirror contactHeader27Dec:
    # usable 550pt, ausat akshar 0.46em, 9.5pt se 0.5 kadam, floor 7pt.
    # Font floor par bhi na aaye to display label chhota (href wahi
    # clickable), item gayab nahi, mobile neeche nahi.
    if len('  |  '.join(t for t, _h in contact_parts)) * 0.46 * 7 > 550:
        _labels = {'linkedin': 'LinkedIn', 'github': 'GitHub', 'portfolio': 'Portfolio'}
        contact_parts = [(_labels.get(kind, text), href)
                         for (text, href), kind in zip(contact_parts, contact_kinds)]
        render_report['contactDisplay'] = [t for t, _h in contact_parts]
    _contact_text = '  |  '.join(t for t, _h in contact_parts)
    _contact_size = 9.5
    while _contact_size > 7 and len(_contact_text) * 0.46 * _contact_size > 550:
        _contact_size = round(_contact_size - 0.5, 1)
    _contact_width = round(len(_contact_text) * 0.46 * _contact_size)
    _fixed_order = ['location', 'phone', 'email', 'linkedin', 'github', 'portfolio']
    _order_ok = contact_kinds == [k for k in _fixed_order if k in contact_kinds]
    if contact_parts and not _order_ok:
        _gate_issues.append(f'contact order galat hai: {contact_kinds}')
    if contact_parts and _contact_width > 550:
        _gate_issues.append(
            f'contact header ek line mein nahi aaya: {len(_contact_text)} chars, '
            f'{_contact_size}pt par ~{_contact_width}pt > 550pt usable')
    render_report['contactOrder'] = list(contact_kinds)
    render_report['contactFontSizePt'] = _contact_size
    render_report['contactOneLine'] = bool(contact_parts) and _contact_width <= 550
    render_report['contactGate'] = {'ok': _order_ok and _contact_width <= 550,
        'order': list(contact_kinds), 'fontSizePt': _contact_size,
        'estimatedWidthPt': _contact_width, 'usableWidthPt': 550}
    render_report['linkGate']['ok'] = not _gate_issues
    if contact_parts:
        p_contact = add_p(space_after=4, align=WD_ALIGN_PARAGRAPH.CENTER)
        for i, (part, href) in enumerate(contact_parts):
            if i > 0:
                p_contact.add_run("  |  ").font.size = Pt(_contact_size)
            if href:
                add_hyperlink(p_contact, part, href, size=_contact_size)
            else:
                r_cp = p_contact.add_run(part)
                r_cp.font.name = 'Times New Roman'
                r_cp.font.size = Pt(_contact_size)
                r_cp.font.color.rgb = RGBColor(0x44, 0x44, 0x44)

    # 2. Professional Summary (Mandatory Executive Section)
    summary = decode_html_entities(resume_data.get('summary') or '')
    summary = re.sub(r'references?\s+(?:are\s+)?available\s+(?:upon|on)\s+request[.!]?', '', summary, flags=re.I).strip()
    # Summary key phrases bold Alekya-style, same connection-word
    # rule as bullets; ** markers union via select_emphasis_spans.
    # Missing summary stays missing: code never fabricates one (the old
    # fallback invented a 35%+ latency claim for every candidate).
    if summary:
        add_header("Professional Summary")
        p_sum = add_p(space_after=3)
        _clean, _accepted = select_emphasis_spans(summary, None, emphasis_state)
        _last = 0
        for _st, _en, _span in _accepted:
            if _st > _last:
                _r = p_sum.add_run(_clean[_last:_st])
                _r.font.name = 'Times New Roman'; _r.font.size = Pt(10)
            _r = p_sum.add_run(_clean[_st:_en])
            _r.font.name = 'Times New Roman'; _r.font.size = Pt(10)
            _r.font.bold = True
            _last = _en
        if _last < len(_clean):
            _r = p_sum.add_run(_clean[_last:])
            _r.font.name = 'Times New Roman'; _r.font.size = Pt(10)

    def _render_experience():
        # 3. Work Experience (bulleted) — proof first
        experiences = resume_data.get('experiences') or resume_data.get('experience') or []
        if experiences:
            add_header("Work Experience")
            for exp_idx, exp in enumerate(experiences):
                company = decode_html_entities(exp.get('company') or '')
                role = decode_html_entities(exp.get('role') or exp.get('title') or '')
                dates = normalize_date_range(decode_html_entities(exp.get('duration') or exp.get('dates') or ''))
                loc = clean_location(exp.get('location') or '')

                p_exp = add_p(space_before=3, space_after=1.5)
                p_exp.paragraph_format.keep_with_next = True  # no widow role/project/education heading at page bottom

                # One-line job header title | employer | dates
                # (blind A/B: employer on separate line cost ATS/readability).
                _header_parts = [x for x in (role, company, dates, loc) if x]
                add_runs_with_placeholders(
                    p_exp, ' | '.join(_header_parts), font_size=10, bold=True,
                    highlighted=highlighted_placeholders)

                bullets = exp.get('bullets') or []
                filtered_bullets = []
                for b in bullets:
                    b_text = decode_html_entities(b if isinstance(b, str) else (b.get('text', '') if isinstance(b, dict) else ''))
                    if b_text and not is_reference_noise(b_text):
                        filtered_bullets.append(b)

                # NO silent bullet cap. The old under-8-YOE rule (first role 5,
                # later roles 2) cut 23 evidence bullets to 13 with no flag
                # anywhere (reality-test critic, 22 Dec 2026). Every sanitized
                # bullet renders; page-fit is a layout concern, never a reason
                # to silently delete proof. render_report below records the
                # counts so any future trim must be explicit + admin-visible.
                bullets_to_render = filtered_bullets
                render_report['experienceBulletsRendered'] += len(bullets_to_render)
                render_report['experienceBulletsCut'] += len(filtered_bullets) - len(bullets_to_render)
                # Page-split control (v8): a short role block (<=4 bullets,
                # e.g. KPIT) keeps together — heading, company and bullets
                # move to the next page whole instead of splitting across
                # the break. Long blocks (7-bullet current role) flow
                # naturally; chaining them would leave a half-empty page.
                _keep_block = len(bullets_to_render) <= 4
                for _bi, b_item in enumerate(bullets_to_render):
                    pb = add_p(space_after=3.5)
                    pb.paragraph_format.left_indent = Inches(0.2)
                    pb.paragraph_format.keep_together = True
                    pb.paragraph_format.widow_control = True
                    # Widow control (five-critic): role header +
                    # kam se kam 2 bullet ek saath (header/subheader
                    # keep_with_next + pehla bullet keep_with_next),
                    # aur aakhri 2 bullet ek saath taaki doosri taraf
                    # akela bullet orphan na bache. Chhota block
                    # (<=4) poora ek saath. Beech ke bullet flow
                    # karte hain, aadha page khaali nahi hota.
                    if _keep_block and _bi < len(bullets_to_render) - 1:
                        pb.paragraph_format.keep_with_next = True
                    elif _bi == 0 and len(bullets_to_render) >= 2:
                        pb.paragraph_format.keep_with_next = True
                    elif _bi == len(bullets_to_render) - 2 and len(bullets_to_render) >= 3:
                        pb.paragraph_format.keep_with_next = True
                    r_dot = pb.add_run("•  ")
                    r_dot.font.name = 'Times New Roman'
                    r_dot.font.size = Pt(9)
                    add_bullet_with_emphasis(pb, b_item, font_size=10, emphasis_state=emphasis_state, highlighted=highlighted_placeholders)

    def _render_projects():
        # 4. Projects
        projects = resume_data.get('projects') or []
        if projects:
            add_header("Projects")
            for proj in projects:
                title = decode_html_entities(proj.get('title') or '')
                stack = decode_html_entities(proj.get('techStack') or proj.get('tools') or '')
                p_proj = add_p(space_before=2.5, space_after=1)
                p_proj.paragraph_format.keep_with_next = True  # no widow role/project/education heading at page bottom
                r_pt = p_proj.add_run(title)
                r_pt.font.name = 'Times New Roman'
                r_pt.font.size = Pt(10)
                r_pt.font.bold = True
                if stack:
                    r_ps = p_proj.add_run(f" | {stack}" if title else stack)
                    r_ps.font.name = 'Times New Roman'
                    r_ps.font.size = Pt(10)
                    r_ps.font.color.rgb = RGBColor(0x44, 0x44, 0x44)
                proj_meta = "  |  ".join([x for x in [normalize_date_range(decode_html_entities(proj.get('dates') or '')), ascii_normalize_uri(decode_html_entities(proj.get('link') or proj.get('url') or ''))] if x])
                if proj_meta:
                    r_pm = p_proj.add_run(f" | {proj_meta}" if (title or stack) else proj_meta)
                    r_pm.font.name = 'Times New Roman'
                    r_pm.font.size = Pt(10)
                    r_pm.font.color.rgb = RGBColor(0x44, 0x44, 0x44)

                pbullets = proj.get('bullets') or ([proj.get('description')] if proj.get('description') else [])
                filtered_pbullets = []
                for pb_item in pbullets:
                    pb_text = decode_html_entities(pb_item if isinstance(pb_item, str) else (pb_item.get('text', '') if isinstance(pb_item, dict) else ''))
                    if pb_text and not is_reference_noise(pb_text):
                        filtered_pbullets.append(pb_item)

                pbullets_to_render = filtered_pbullets
                render_report['projectBulletsRendered'] += len(pbullets_to_render)
                render_report['projectBulletsCut'] += len(filtered_pbullets) - len(pbullets_to_render)
                for _pbi, pb_item in enumerate(pbullets_to_render):
                    pb = add_p(space_after=3.5)
                    pb.paragraph_format.left_indent = Inches(0.2)
                    pb.paragraph_format.keep_together = True
                    pb.paragraph_format.widow_control = True
                    if len(pbullets_to_render) <= 4 and _pbi < len(pbullets_to_render) - 1:
                        pb.paragraph_format.keep_with_next = True
                    elif _pbi == 0 and len(pbullets_to_render) >= 2:
                        pb.paragraph_format.keep_with_next = True
                    elif _pbi == len(pbullets_to_render) - 2 and len(pbullets_to_render) >= 3:
                        pb.paragraph_format.keep_with_next = True
                    r_dot = pb.add_run("•  ")
                    r_dot.font.name = 'Times New Roman'
                    r_dot.font.size = Pt(9)
                    add_bullet_with_emphasis(pb, pb_item, font_size=10, emphasis_state=emphasis_state, highlighted=highlighted_placeholders)

    def _render_skills():
        # 5. Technical Skills (compact, categorized, dense bullet-proven
        # wall) — AFTER experience + projects: proof first, wall second
        # (Alekya universal, v11/G; supersedes skills-before-experience).
        # No original section is dropped by the reorder.
        skills_data = resume_data.get('skills')
        if isinstance(skills_data, dict):
            # Mirror of skillCasing.normalizeCategorizedSkills: statistics /
            # experimentation skills never sit in an engineering/cloud bucket.
            skills_data = {k: list(v) if isinstance(v, list) else v
                           for k, v in skills_data.items()}
            _stats_re = re.compile(r'^(regression|a/b\b.*|hypothesis testing|statistical analysis|statistics|t-?tests?|anova|cohort analysis)$', re.I)
            _eng_re = re.compile(r'engineering|cloud|infrastructure|devops|backend|platform|testing|\bqa\b', re.I)
            _analytics_cat = next((c for c in skills_data
                                   if re.search(r'domain|analytics|statistics|analysis', c, re.I)), None)
            for _cat in list(skills_data.keys()):
                if not _eng_re.search(_cat) or not isinstance(skills_data[_cat], list):
                    continue
                _staying = []
                for _sk in skills_data[_cat]:
                    _base = re.sub(r'\s*\(.*\)\s*$', '', str(_sk)).strip()
                    if _stats_re.match(_base):
                        _target = _analytics_cat or 'Statistics & Analytics'
                        skills_data.setdefault(_target, [])
                        if _sk not in skills_data[_target]:
                            skills_data[_target].append(_sk)
                    else:
                        _staying.append(_sk)
                skills_data[_cat] = _staying
        if skills_data:
            _bullet_corpus = ' '.join([
                str(resume_data.get('summary') or ''),
                ' '.join(str(_item.get('techStack') or '') + ' ' +
                         str(_item.get('title') or '')
                         for _item in (resume_data.get('projects') or [])),
                ' '.join(
                    (b if isinstance(b, str) else (b.get('text', '') if isinstance(b, dict) else ''))
                    for _sec in ('experiences', 'experience', 'projects')
                    for _item in (resume_data.get(_sec) or [])
                    for b in (_item.get('bullets') or []))])
            _raw_groups = group_categorized_skills(skills_data)
            skill_groups = compact_skill_groups(_raw_groups, bullet_text=_bullet_corpus)
            render_report['skillsEntriesBefore'] = sum(len(n) for _, n in _raw_groups)
            render_report['skillsEntriesRendered'] = sum(len(n) for _, n in skill_groups)
            render_report['skillsRowsRendered'] = len(skill_groups)
            render_report['skillsCharsRendered'] = sum(
                len(str(cat or '')) + 2 + len(', '.join(names))
                for cat, names in skill_groups)
            if skill_groups:
                _sk_head = add_header(_skills_heading)
                _sk_head.paragraph_format.keep_with_next = True
                for _ski, (cat, deduped) in enumerate(skill_groups):
                    p_sk = add_p(space_after=1.5)
                    # Page boundary (blind re-test balance): rows
                    # break only at category boundaries so some
                    # skills can show on page 1; a category row
                    # itself never splits. Heading keep_with_next
                    # above binds heading to the first row.
                    p_sk.paragraph_format.keep_together = True
                    p_sk.paragraph_format.widow_control = True
                    if cat:
                        r_cat = p_sk.add_run(f"{format_skill_title_case(str(cat).replace(chr(95), chr(32)))}: ")
                        r_cat.font.name = 'Times New Roman'
                        r_cat.font.size = Pt(10)
                        r_cat.font.bold = True
                    r_val = p_sk.add_run(", ".join(deduped))
                    r_val.font.name = 'Times New Roman'
                    r_val.font.size = Pt(10)

    def _render_education():
        # 6. Education
        education = resume_data.get('education') or []
        if education:
            add_header("Education")
            for edu in education:
                school = decode_html_entities(edu.get('school') or edu.get('institution') or '')
                degree = decode_html_entities(edu.get('degree') or '')
                dates = normalize_date_range(decode_html_entities(edu.get('dates') or edu.get('year') or ''))
                loc = decode_html_entities(edu.get('location') or '')
                # No hardcoded school->city guesses: a missing location stays
                # blank rather than inventing one for a named institution.

                p_edu = add_p(space_before=2, space_after=1)
                p_edu.paragraph_format.keep_with_next = True  # no widow role/project/education heading at page bottom
                r_sch = p_edu.add_run(school)
                r_sch.font.name = 'Times New Roman'
                r_sch.font.size = Pt(10)
                r_sch.font.bold = True
                if dates:
                    r_ed = p_edu.add_run(f" | {dates}" if school else dates)
                    r_ed.font.name = 'Times New Roman'
                    r_ed.font.size = Pt(10)
                    r_ed.font.bold = True

                # Round81 mirror: GPA/coursework/honors render.
                _edu_extra = []
                _gpa = decode_html_entities(edu.get('gpa') or edu.get('cgpa') or '')
                if _gpa:
                    _edu_extra.append(_gpa if re.match(r'(?i)(cgpa|gpa|percentage)', _gpa) else f"GPA: {_gpa}")
                for _d in edu.get('details') or []:
                    _t = decode_html_entities(_d if isinstance(_d, str) else '')
                    if _t:
                        _edu_extra.append(_t)
                for _extra in _edu_extra:
                    p_ex = add_p(space_after=2)
                    r_ex = p_ex.add_run(_extra)
                    r_ex.font.name = 'Times New Roman'
                    r_ex.font.size = Pt(9.5)
                if degree or loc:
                    p_deg = add_p(space_after=2)
                    if degree:
                        r_dg = p_deg.add_run(degree)
                        r_dg.font.name = 'Times New Roman'
                        r_dg.font.size = Pt(9.5)
                        r_dg.font.italic = True
                    if loc:
                        r_dl = p_deg.add_run(f" | {loc}" if degree else loc)
                        r_dl.font.name = 'Times New Roman'
                        r_dl.font.size = Pt(9.5)
                        r_dl.font.italic = True

    def _render_certifications():
        # 7. Certifications
        certifications = resume_data.get('certifications') or []
        valid_certs = []
        for cert in certifications:
            c_text = decode_html_entities(cert if isinstance(cert, str) else (cert.get('name') or cert.get('title') or ''))
            # Round81 mirror: issuer/year render once.
            if c_text and not isinstance(cert, str):
                _issuer = decode_html_entities(cert.get('issuer') or '')
                _year = str(cert.get('year') or '')
                if _issuer and _issuer.lower() not in c_text.lower():
                    c_text = f"{c_text} | {_issuer}"
                if _year and _year not in c_text:
                    c_text = f"{c_text} | {_year}"
            if c_text and not is_reference_noise(c_text):
                valid_certs.append(c_text)
        if valid_certs:
            # Aditya (24 Dec 2026 IST): heading is always
            # "Certifications"; badges/courses live inside it.
            # "Training and Badges" heading removed.
            _cert_heading = 'Certifications'
            render_report['certificationsHeading'] = _cert_heading
            add_header(_cert_heading)
            for cert_text in valid_certs:
                pb = add_p(space_after=3.5)
                pb.paragraph_format.left_indent = Inches(0.2)
                r_dot = pb.add_run("•  ")
                r_dot.font.name = 'Times New Roman'
                r_dot.font.size = Pt(9)
                r_cert = pb.add_run(cert_text)
                r_cert.font.name = 'Times New Roman'
                r_cert.font.size = Pt(10)

    # Section order variant (27 Dec 2026): default proof-first
    # (experience, projects, skills, education, certifications —
    # Alekya/r7, bina evidence default nahi badla); competencies-first
    # sirf flag par (skills summary ke turant baad, heading Core
    # Competencies) judge A/B ke liye. JS mirror sectionOrder27Dec.js:
    # resume_data['sectionOrderVariant'] > env > default. Purana
    # resume_data['sectionOrder'] list bhi chalta hai jab variant na ho.
    _variant_raw = str(resume_data.get('sectionOrderVariant')
                       or os.environ.get('RESUME_SECTION_ORDER_VARIANT') or ''
                       ).strip().lower().replace('\u2011', '-')
    _variant_aliases = {'competencies-first': 'competencies-first',
        'core-competencies-first': 'competencies-first',
        'skills-first': 'competencies-first', 'competencies': 'competencies-first',
        'skills-upar': 'competencies-first', 'proof-first': 'proof-first',
        'alekya': 'proof-first', 'r7': 'proof-first', 'skills-below': 'proof-first'}
    _section_variant = _variant_aliases.get(_variant_raw, 'proof-first')
    _skills_heading = ('Core Competencies' if _section_variant == 'competencies-first'
                       else 'Technical Skills')
    render_report['sectionOrderVariant'] = _section_variant
    _section_renderers = {'experience': _render_experience,
        'projects': _render_projects, 'skills': _render_skills,
        'education': _render_education,
        'certifications': _render_certifications}
    if _variant_raw:
        _order = (['skills', 'experience', 'projects', 'education', 'certifications']
                  if _section_variant == 'competencies-first'
                  else ['experience', 'projects', 'skills', 'education', 'certifications'])
    else:
        _requested_order = resume_data.get('sectionOrder') or []
        _order = [s for s in _requested_order if s in _section_renderers]
        for _s in ('experience', 'projects', 'skills', 'education', 'certifications'):
            if _s not in _order:
                _order.append(_s)
    for _s in _order:
        _section_renderers[_s]()

    # 8. Achievements / Languages / Links (preserve when present; never drop)
    def _to_items(arr):
        items = []
        for item in arr or []:
            text = decode_html_entities(item if isinstance(item, str) else (item.get('text') or item.get('name') or item.get('title') or ''))
            if text and not is_reference_noise(text):
                items.append(text)
        return items

    achievement_items = _to_items(resume_data.get('achievements'))
    if achievement_items:
        add_header("Achievements")
        for text in achievement_items:
            pb = add_p(space_after=3.5)
            pb.paragraph_format.left_indent = Inches(0.2)
            pb.add_run("\u2022  ").font.size = Pt(9)
            r = pb.add_run(text)
            r.font.name = 'Times New Roman'
            r.font.size = Pt(10)

    language_items = _to_items(resume_data.get('languages'))
    if language_items:
        add_header("Languages")
        p_lang = add_p(space_after=2)
        r = p_lang.add_run("  |  ".join(language_items))
        r.font.name = 'Times New Roman'
        r.font.size = Pt(10)

    # No duplicate LINKS section: skip generic labels, anything already
    # on the contact line, and duplicates within the list.
    link_items = []
    _seen_link_keys = set()
    for item in resume_data.get('links') or []:
        if isinstance(item, str):
            label, url = '', item.strip()
        else:
            label = decode_html_entities(item.get('label') or item.get('name') or '')
            url = decode_html_entities(item.get('url') or item.get('link') or '')
        if not url and label:
            url = label  # bare label bhi girao mat
        if not url:
            continue
        # Generic synthesized URL (linkedin.com/in/LinkedIn) kabhi
        # nahi; contact line par pehle se hai to duplicate nahi.
        if re.search(r'(?:linkedin\.com/in|github\.com)/(?:linkedin|github|profile|user|username|name)/?$', url, re.I):
            continue
        if label and label.lower() in contact_link_keys:
            continue
        key = _link_key(re.sub(r'\[.*?\]\((.*?)\)', r'\1', url))
        if key in contact_link_keys or key in _seen_link_keys:
            continue
        _seen_link_keys.add(key)
        link_items.append((f"{label}: {url}" if label and url != label else url,
                           None if _is_generic_link(url) else
                           (url if re.match(r'https?://', url) else 'https://' + url.lstrip('/'))))
    if link_items:
        add_header("Links")
        for text, href in link_items:
            pb = add_p(space_after=3.5)
            pb.paragraph_format.left_indent = Inches(0.2)
            pb.add_run("\u2022  ").font.size = Pt(9)
            if href:
                add_hyperlink(pb, text, href, size=10)
            else:
                r = pb.add_run(text)
                r.font.name = 'Times New Roman'
                r.font.size = Pt(10)

    # Round81 mirror: misc/additional information renders.
    misc_items = _to_items(resume_data.get('misc') or resume_data.get('additionalInformation'))
    if misc_items:
        add_header("Additional Information")
        for text in misc_items:
            pb = add_p(space_after=3.5)
            pb.paragraph_format.left_indent = Inches(0.2)
            pb.add_run("\u2022  ").font.size = Pt(9)
            r = pb.add_run(text)
            r.font.name = 'Times New Roman'
            r.font.size = Pt(10)

    _known_sections = ('Professional Summary', 'Work Experience',
                       'Projects', 'Technical Skills', 'Core Competencies',
                       'Education', 'Certifications',
                       'Achievements', 'Languages', 'Links', 'Additional Information')
    render_report['sectionOrder'] = [
        t for p in doc.paragraphs
        for t in _known_sections
        if p.text.strip().upper() == t.upper()
    ]
    render_report['boldSpans'] = list(emphasis_state['rendered'])
    render_report['boldSpansRendered'] = len(emphasis_state['rendered'])
    # Document metadata gate (Claude, 24 Dec 2026 IST): author/title
    # are the candidate's, never the tool's. Default template ships
    # author "python-docx", visible in file properties / PDF Author.
    _meta_name = name.title() if name.isupper() else name
    _meta_role = format_skill_title_case(
        (subtitle or role_title or '').split('|')[0].strip())
    _meta_title = (f"{_meta_name} - {_meta_role} Resume" if _meta_role
                   else f"{_meta_name} - Resume")
    _tool_re = re.compile(
        r'python-docx|libreoffice|microsoft word|crafture|openai|'
        r'chatgpt|claude|muse|docx generator', re.I)
    _meta_issues = []
    if _tool_re.search(_meta_name) or _tool_re.search(_meta_title):
        _meta_issues.append('tool name in metadata author/title')
    if not _meta_name or _meta_name.lower() == 'candidate name':
        _meta_issues.append('candidate name missing for metadata author')
    cp = doc.core_properties
    cp.author = _meta_name
    cp.last_modified_by = _meta_name
    cp.title = _meta_title
    cp.subject = _meta_role or 'Resume'
    cp.category = 'Resume'
    cp.comments = ''
    cp.keywords = ''
    cp.version = '1'
    cp.revision = 1
    render_report['metadata'] = {
        'author': cp.author, 'title': cp.title,
        'lastModifiedBy': cp.last_modified_by,
        'ok': not _meta_issues, 'issues': _meta_issues,
    }
    if any('tool name' in i for i in _meta_issues):
        raise ValueError(
            f"metadata gate failed: tool name in author/title "
            f"({_meta_name!r} / {_meta_title!r})")
    doc.save(output_path)
    return render_report

if __name__ == '__main__':
    if len(sys.argv) < 3:
        print("Usage: pythonDocxGenerator.py <input_json> <output_docx>")
        sys.exit(1)

    input_json = sys.argv[1]
    output_docx = sys.argv[2]

    with open(input_json, 'r', encoding='utf-8') as f:
        data = json.load(f)

    report = build_docx_from_json(data, output_docx)
    print("SUCCESS")
    print("RENDER_REPORT " + json.dumps(report))