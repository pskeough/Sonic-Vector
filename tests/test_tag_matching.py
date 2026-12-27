"""Tag matching produces a profile for real-world Last.fm tags.

Regression guard for the flat-mix bug: the matcher compared whole tags against a
mostly-single-word vocabulary, so any track whose tags were all phrases
("ambient techno", "neo soul", "jazz fusion") matched nothing, every weight came
out 0.0, and the console showed a mix of all zeros on a track that should
clearly have had an opinion applied to it.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from embed_song_predictor import SemanticEQPredictor

# Tags as Last.fm actually returns them: multi-word, inconsistently hyphenated,
# mixed with region and language tags that carry no sonic meaning.
PHRASE_ONLY_TAGS = {
    "ambient techno": ["ambient techno", "deep house", "minimal techno"],
    "neo soul": ["neo soul", "neo-soul"],
    "jazz fusion": ["jazz fusion", "modal jazz"],
    "post rock": ["post-rock", "instrumental rock", "shoegaze"],
    "melodic dubstep": ["melodic dubstep", "future bass"],
    "k-pop": ["k-pop", "korean pop", "girl group"],
    "abstract hip hop": ["chill abstract hip hop", "jazz rap", "congolese", "canada"],
}

# The same genre in its different spellings has to land on the same profile,
# because which spelling arrives is an accident of who tagged the track.
HYPHEN_VARIANTS = [("hip-hop",), ("hip hop",), ("Hip Hop",)]

failures = []


def check(label, condition):
    print(("  [PASS] " if condition else "  [FAIL] ") + label)
    if not condition:
        failures.append(label)


print("TAG MATCHING - real tags produce a real mix")
print("-" * 72)

predictor = SemanticEQPredictor()
check("centroids are loaded", len(predictor.centroids) > 0)

for label, tags in PHRASE_ONLY_TAGS.items():
    weights = predictor.calculate_similarity_weights(tags)
    active = {p: round(w, 3) for p, w in weights.items() if w > 0}
    check(f"'{label}' matches a profile instead of going flat -> {active}", bool(active))

variant_results = [
    tuple(sorted(p for p, w in predictor.calculate_similarity_weights(list(v)).items() if w > 0))
    for v in HYPHEN_VARIANTS
]
check(
    f"hyphen and case variants agree -> {variant_results[0]}",
    len(set(variant_results)) == 1 and bool(variant_results[0]),
)

# Weights are normalized, so a match must still sum to 1.0. A matcher that
# double-counted phrase and token hits would drift here.
weights = predictor.calculate_similarity_weights(["ambient techno", "deep house"])
check("weights sum to 1.0 on a match", abs(sum(weights.values()) - 1.0) < 1e-6)

# A genuinely meaningless tag set must still report no opinion rather than
# inventing one. Flat is the honest answer there.
noise = predictor.calculate_similarity_weights(["seen live", "favourite", "2019", "xyzzy"])
check("meaningless tags stay flat", all(w == 0.0 for w in noise.values()))

# Tokens that only exist as filler inside a vocabulary phrase must not match on
# their own, or every tag would hit every profile.
filler = predictor.calculate_similarity_weights(["songs about the sea and rain"])
check("filler words do not match", all(w == 0.0 for w in filler.values()))

print("-" * 72)
if failures:
    print(f"FAIL: {len(failures)} check(s) failed.")
    for f in failures:
        print("  - " + f)
    sys.exit(1)
print("PASS: phrase tags, hyphen variants and noise are all handled correctly.")
