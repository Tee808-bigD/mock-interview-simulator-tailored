// Server-side rubric scoring for spoken/typed interview answers.

function containsTerm(normalizedText, term) {
  const t = term.toLowerCase().trim();
  if (t.length <= 3) {
    const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(normalizedText);
  }
  return normalizedText.includes(t);
}

export function scoreAnswer(question, answerText) {
  const normalized = String(answerText || "")
    .toLowerCase()
    .replace(/[^\w\s-]/g, " ");

  const points = question.verifiedPoints || [];
  const matchedLabels = [];
  const matchedTerms = [];

  for (const pt of points) {
    const matchedTerm = pt.terms.find((term) => containsTerm(normalized, term));
    if (matchedTerm) {
      matchedLabels.push(pt.label);
      matchedTerms.push(matchedTerm);
    }
  }

  const totalPoints = points.length || 1;
  const coverage = matchedLabels.length / totalPoints;

  const wordCount = String(answerText || "").trim().split(/\s+/).filter(Boolean).length;
  const reasoningBonus =
    /(because|trade-off|tradeoff|however|therefore|first|second|then|finally|metric|latency|throughput)/i.test(
      answerText
    )
      ? 6
      : 0;
  const lengthBonus = Math.min(7, Math.floor(wordCount / 8));

  const technical = Math.min(
    97,
    Math.max(45, Math.round(58 + coverage * 34 + lengthBonus + reasoningBonus))
  );
  const structure = Math.min(
    98,
    Math.max(50, Math.round(62 + coverage * 28 + (reasoningBonus > 0 ? 5 : 0)))
  );
  const overall = Math.round(technical * 0.55 + structure * 0.45);

  let feedback;
  if (coverage >= 0.75) {
    feedback = `Verified Match (${matchedLabels.length}/${totalPoints} rubric points): Strong, well-structured engineering explanation.`;
  } else if (coverage >= 0.4) {
    feedback = `Partially Verified (${matchedLabels.length}/${totalPoints} rubric points): Solid start—add more concrete mechanisms and trade-offs.`;
  } else {
    feedback = `Incomplete / Unverified (${matchedLabels.length}/${totalPoints} rubric points): Consider revealing the verified model answer or covering more rubric items.`;
  }

  return {
    matchedLabels,
    matchedTerms,
    coverage,
    totalPoints,
    matchedCount: matchedLabels.length,
    technical,
    structure,
    overall,
    feedback,
  };
}

export const REVEAL_FEEDBACK =
  "Verified model answer revealed — study the rubric points below and try speaking it in your own words.";
