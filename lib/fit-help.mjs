import { publicMessage } from './providers.mjs';
const imageLimit = 3 * 1024 * 1024;

export function validPhoto(photo) {
  if (photo == null) return true;
  if (typeof photo !== 'string' || photo.length > Math.ceil(imageLimit / 3) * 4 + 32) return false;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
  if (!match) return false;
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > imageLimit || bytes.length < 12) return false;
  if (match[1] === 'jpeg') return bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  if (match[1] === 'png')
    return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
}

export async function answerInstall(providers, product, guide, step, { question, photo, history = [] }) {
  const recent = (Array.isArray(history) ? history : [])
    .filter(
      (turn) =>
        turn.productId === product.id && turn.guideId === guide.id && typeof turn.question === 'string',
    )
    .slice(-5)
    .map((turn) => ({
      stepId: turn.stepId,
      question: turn.question.slice(0, 1200),
      answer: String(turn.answer || '').slice(0, 1300),
    }));
  const source = guide.sections[step.id] || step.body;
  const payload = {
    car: product.car,
    product: {
      id: product.id,
      name: product.name,
      manufacturer: product.manufacturer,
      partNumber: product.partNumber,
      variant: product.variant,
      attachment: product.method,
      fitment: product.fit,
    },
    manual: {
      id: guide.id,
      title: guide.title,
      source: step.sourceUrl,
      reference: step.reference,
      section: source.slice(0, 2800),
      listingCautions: guide.listingCautions || [],
      cautions: guide.cautions.join(' ').slice(0, 1400),
    },
    step: { id: step.id, title: step.title, action: step.body },
    recent,
    question,
  };
  try {
    const answer = await providers.chat(
      'Answer the question in plain UK English using only this product and the supplied manufacturer section. Use the recent conversation as context, not mechanical evidence. Cite the supplied page or section for mechanical actions, and attribute product fitment to the retailer. Use plain text without Markdown. Describe only what is visible in a photo. If the manual or image does not resolve the observation, identify the exact missing marking, view, measurement or manufacturer instruction. Pause where it is unclear. Never invent hardware, force, timing, torque or compatibility.',
      payload,
      { photo, tokens: 700, vision: Boolean(photo) },
    );
    return { mode: 'groq', answer, reference: step.reference, sourceUrl: step.sourceUrl };
  } catch (e) {
    if (!e.provider) throw e;
    const q = question.toLowerCase();
    const topic = product.guideData?.helpTopics?.find(
      (t) =>
        t.mentions.some((s) => q.includes(s)) &&
        (!t.qualifiers || t.qualifiers.some((s) => q.includes(s))),
    );
    const answer =
      topic?.answer ||
      (step.detail ||
        'Compare the part marking and layout with the source illustration. Ask the manufacturer to identify any difference before proceeding.') +
        '\n\n' +
        source;
    return {
      mode: 'source',
      answer:
        answer +
        (photo
          ? '\n\nThe photo could not be analysed. Describe the visible marking or connection.'
          : ''),
      notice: publicMessage(e, 'The step helper is unavailable right now, so this answer comes from the guide itself.'),
      reference: topic?.reference || step.reference,
      sourceUrl: topic ? guide.url.split('#')[0] + '#page=' + topic.page : step.sourceUrl,
    };
  }
}
