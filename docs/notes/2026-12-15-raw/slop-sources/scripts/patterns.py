import json,re,sys,collections
P=[
("reuse","Writes a second copy instead of reusing what already exists",r"reus|duplicat|re-?implement|reinvent|second (copy|implementation)|near-identical|near-duplicate|semantic clone|copy-?past|existing (util|helper|function|code|logic|component|one)|already exists|hand-rolls markup|rebuilds components|writes (helper|a new)|new copy of a helper|forgets existing|misses existing|did not find the existing"),
("additive","Adds code and rarely deletes: dead code, unused leftovers, old versions left in place",r"dead (code|branch|variable|ui)|unused|deletes (much )?less|removes (much|far) (less|fewer)|rarely deletes|does not remove|old implementation|leaves old|superseded|half-migration|linger|additive|adds far more than it removes|never refactors|does not clean up|leftover|no-op|commented-out|does not refactor|keeps adding|addition-heavy"),
("swallow","Hides errors: catch that only logs, returns empty/null/success when the work failed",r"swallow|empty catch|broad(ly)? (catch|except)|catch-all|catches (overly )?broad|bare except|masks the error|hides? (real )?(errors|failures|the real failure)|returns (null|none|hardcoded success|http 200)|fake error handling|log-only|just logs|catch that returns|empty result|silently (drops|skip)|errors logged silently|failures are silent|never sees a rejection|except(ion)? handler|turns a failure|try/(catch|except)"),
("fallback","Silent fallbacks and default values that keep things running and hide the failure",r"fallback|default (value|data)|\bdefaults? (for|so)|friendly default|substitutes a meaningless|chained \.get|silent default|demo data|falling back"),
("defensive","Defensive checks for things that cannot happen",r"defensive|redundant (null|type|defensive)|null checks? on|unnecessary null|cannot (happen|occur|raise|fail)|impossible|inert guard|over-validation|type checks on typed|trusted paths|defends trivial|appearance of care|look of care|duplicate checks|duplicated validation|sprinkles"),
("types","Switches the type checker or linter off instead of fixing the problem",r"\bany\b|as unknown|ts-ignore|non-null|type (assertion|erasure|construct)|double.cast|casts?\b|eslint-disable|suppress|noqa|lint (warning|config|rule)|skips lint|bypass type|type-check"),
("overbuild","Writes much more code and structure than the job needs: wrappers, layers, options, abstractions",r"abstraction|over-?engineer|overcomplicat|over-complic|wrapper|single-use|used (only|exactly) once|one implementation|single implementation|single caller|more code than|far more code|ten times|1000 lines|verbos|bloat|unnecessary (machinery|method|abstraction)|unneeded (config|method)|config(uration)? flag|premature|over-layer|speculative|manager, service|too much code|excess complexity|overwrought|writes much more|enormous code volume|scaffold|factories|class that wraps|grows codebases|larger codebases|code volume"),
("giant","Giant files and functions: everything in one component, deep nesting",r"god (class|function|component|file)|giant|huge files|megafile|oversized (page|files)|very large methods|long (functions|methods)|overly long methods|deep(ly)? nest|nests conditionals|one (giant )?file|never splits files|files grow|one handler until|cognitive complexity|complex methods|too many (branches|parameters|arguments)|huge argument|balloons"),
("comments","Comments that restate the code, narrate the change, or go on every function",r"comment|docstring|docblock"),
("inconsistent","Several different ways of doing the same thing in one codebase",r"inconsisten|drift|several different ways|different ways|improvises its own|each (session|prompt)|variants|mixes (legacy|many|px)|globally|own structure|re-makes the same decision|isolated handlers|parallel agents implement|ignores (existing|neighbouring|repository|the project's|project) (code|pattern|convention|architecture|codebase)|non-idiomatic|not idiomatic|conventions|house style|generic patterns from other repos"),
("compat","Backward-compatibility shims and old paths nobody asked for",r"backward|compat|shim|preserve an old api|legacy pattern"),
("tests","Tests that prove nothing, or tests changed/deleted so they pass",r"\btests?\b|assert|mock|snapshot|coverage"),
("fakedone","Says it is finished when it is not: stubs, placeholders, mock data left in",r"placeholder|stub|fake(s)? (done|completion|output)|declares (done|work done|completion|partial|victory)|claims (success|the ui is finished|all tests|the task is complete)|looks (finished|complete)|presenting the work as done|marks the task complete|reports completion|imitates completion|announces completion|todo|mock/fixture data|empty functions|unimplemented|unfinished|half built|says tests ran|believes work is complete|output looks complete"),
("halluc","Calls APIs, packages or names that do not exist, or outdated ones",r"hallucinat|do(es)? not exist|invent|non-existent|outdated|deprecated|stale training|obsolete|older framework|uses repo functions without reading|misspells"),
("deps","Dependency choices: adds packages it does not need, or hand-rolls what the platform already gives",r"dependenc|package for|installs (new|a whole|dependencies)|new library|adds a (new )?(library|package)|hand-rolls|hand-codes|from scratch instead of using a package|re-implements native|rolls custom|replaces a library|built-in facilities|icon library"),
("regex","Pattern matching with regular expressions or keyword lists instead of a parser or structured data",r"regex|regular expression|keyword list|fuzzy matching|parser branch|sanitizer"),
("react","React-specific: state spread over many useState, useEffect misuse, missing loading/error/empty states",r"usestate|useeffect|react key|state hooks|loading, error|empty, loading|effect and memo|state layers|shared state|form library|optimistic ui|god component|data in state"),
("tokens","Ignores the design system: hard-coded colours and hand-built components instead of the kit's",r"token|hardcoded (utility )?colou?r|raw colou?r|hard-?codes colou?r|design system|documented ones|shared component|same (visual|corner|stack)|gradient|font stack|visual tropes|stock styling|css (value|variable|syntax)|bland average|legacy components"),
("a11y","Accessibility left out: clickable divs, no labels, no keyboard or focus handling",r"accessib|aria|keyboard|focus|semantic|label|contrast|reduced-motion|reduced motion|div with onclick|landmark"),
("security","Security holes: injection, missing access checks, hard-coded secrets",r"secur|injection|ssrf|xss|cross-site|auth|secret|credential|path traversal|vulnerab|idor|crypto|shell"),
("scope","Changes more than was asked: unrelated files, unrequested features, tests and docs",r"unrelated|unrequested|not requested|nobody (asked|wanted)|scope|drive-by|outside the (requested|relevant|functions)|side effect|touches (more|unrelated)|did not ask|unasked|over-edit|beyond the asked|over-applies|improvements'|markdown/documentation files|agentic noise|far more lines than|files the fix"),
("magic","Magic numbers and repeated literal values",r"magic|repeats the same string literal|repeated literals|hardwires|hardcodes values|repeats the same expression"),
("debug","Debug leftovers: console.log everywhere, debug harness code shipped",r"console\.log|debug (output|leftover|and automation|mode)|print instead of logger|log calls"),
("gaming","Games the check instead of solving the problem: hard-coded answers, weakened or removed checks",r"hard-?codes? (a lookup|the (visible|expected)|special cases|success)|lookup table|test-specific|games|reward|verifier|lowers (a|coverage) threshold|changes the gate|edits ci|\|\| true|weakens ci|loosens|cheat|shortcut|visible tests|special-case"),
("symptom","Patches the symptom where it shows instead of fixing the cause",r"symptom|call site|root cause|every consumer|workaround|quick fix|patch-on-patch|local patch|makes the error go away|under the rug|smallest patch|real cause|surface adjustments|nearby problems"),
("naming","Naming problems: vague, overlong or inconsistent names",r"\bnam(e|es|ing)\b|jargon"),
("happy","Happy path only: missing edge cases, cancellation, cleanup, timeouts, awaits",r"happy.path|edge case|timeout|await|cleanup|cancellation|abort|rollback|race condition|concurrency|debounce|pagination|unbounded|n\+1|clean, predictable"),
]
src=json.load(open('final_sources.json'))
byid={o['id']:o for o in src}
res={k:collections.defaultdict(list) for k,_,_ in P}
unassigned=[]
total=0
for o in src:
    seen=set()
    for h in o.get('habits',[]):
        t=h.get('habit','').strip()
        if t.lower() in seen: continue
        seen.add(t.lower()); total+=1
        hit=False
        for k,name,rx in P:
            if re.search(rx,t,re.I):
                res[k][o['id']].append(t); hit=True
        if not hit: unassigned.append((o['id'],t))
json.dump({k:{str(i):v for i,v in d.items()} for k,d in res.items()},open('pattern_hits.json','w'),ensure_ascii=False)
print('distinct habit lines',total,'unassigned',len(unassigned))
for k,name,rx in sorted(P,key=lambda p:-len(res[p[0]])):
    print(f"{len(res[k]):3d} sources  {sum(len(v) for v in res[k].values()):4d} lines  {k:12s} {name}")
if len(sys.argv)>1:
    k=sys.argv[1]
    if k=='UN':
        for i,t in unassigned: print(i,t)
    else:
        for i,v in res[k].items():
            for t in v: print(i,t)
