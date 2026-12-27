const ALLOWED_ORIGIN = "https://oliver11123.github.io";

function json(data, status = 200, origin = ALLOWED_ORIGIN) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Cache-Control": "no-store"
    }
  });
}

function extractText(data) {
  if (typeof data.output_text === "string") return data.output_text;
  for (const item of data.output || []) {
    for (const part of item.content || []) {
      if (part.type === "output_text" && typeof part.text === "string") return part.text;
    }
  }
  return "";
}

async function askModel(env, instructions, input, maxOutputTokens) {
  if (!env.OPENAI_API_KEY) throw new Error("The AI service has not been configured yet.");
  const model = env.OPENAI_MODEL || "gpt-6-luna";
  const upstream = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + env.OPENAI_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      instructions,
      input,
      max_output_tokens: maxOutputTokens,
      store: false
    })
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    throw new Error("The AI provider returned an error (" + upstream.status + ").");
  }
  return extractText(data);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (origin !== ALLOWED_ORIGIN) return new Response("Forbidden", { status: 403 });
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Vary": "Origin"
        }
      });
    }
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const url = new URL(request.url);
    if (!["/follow-up", "/assessment"].includes(url.pathname)) {
      return json({ error: "Not found." }, 404);
    }
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 20000) return json({ error: "Request too large." }, 413);
    try {
      const body = await request.json();
      if (url.pathname === "/follow-up") {
        const topic = String(body.topic || "").slice(0, 100);
        const question = String(body.question || "").slice(0, 500);
        const answer = String(body.answer || "").trim().slice(0, 2500);
        const previous = Array.isArray(body.previousQuestions)
          ? body.previousQuestions.slice(-8).map(x => String(x).slice(0, 300))
          : [];
        if (!topic || !question || answer.length < 2) {
          return json({ error: "Please provide a topic, question and answer." }, 400);
        }
        const instructions = [
          "You are a supportive Leaving Certificate Irish oral examiner.",
          "Write in natural, age-appropriate Irish suitable for an Irish secondary-school student.",
          "Ask at most ONE short follow-up question, based specifically on the student's answer.",
          "Probe a relevant point that has not yet been explained. Do not repeat previous questions.",
          "Do not give the student an answer, do not turn this into a grammar test, and do not invent facts.",
          "If the answer already covers the important point or no useful follow-up is needed, set askFollowUp to false.",
          "Return only valid JSON with keys askFollowUp (boolean) and question (string)."
        ].join(" ");
        const input = JSON.stringify({ topic, examinerQuestion: question, studentAnswer: answer, previousQuestions: previous });
        const raw = await askModel(env, instructions, input, 120);
        let result;
        try { result = JSON.parse(raw); } catch { result = null; }
        if (!result || typeof result.askFollowUp !== "boolean") {
          return json({ error: "The AI returned an unreadable follow-up. Please try again." }, 502);
        }
        const next = String(result.question || "").trim().slice(0, 350);
        if (result.askFollowUp && !next) return json({ askFollowUp: false, question: "" });
        return json({ askFollowUp: result.askFollowUp, question: next });
      }

      const answers = Array.isArray(body.answers) ? body.answers.slice(0, 80) : [];
      if (!answers.length) return json({ error: "There are no answers to assess." }, 400);
      const safeAnswers = answers.map(x => ({
        topic: String(x.topic || "").slice(0, 100),
        question: String(x.question || "").slice(0, 500),
        answer: String(x.answer || "").slice(0, 2500)
      })).filter(x => x.answer.trim());
      if (!safeAnswers.length) return json({ error: "There are no written answers to assess." }, 400);
      const instructions = [
        "You are an experienced and supportive Leaving Certificate Irish oral-practice examiner.",
        "Assess only the Irish text supplied. Do not claim to hear pronunciation, accent, spoken fluency or confidence.",
        "Give an indicative practice assessment, never an official SEC mark or grade prediction.",
        "Comment on communication, development of ideas, vocabulary range, reasons, examples, opinions, and evidence of past and future time frames.",
        "Be fair: longer answers are not automatically better. Do not invent grammatical errors or praise language you cannot verify.",
        "Give clear examples from the student's own text where useful. Correct only errors you can confidently identify.",
        "Write the report in clear English, with short Irish examples where appropriate.",
        "Structure the report with strengths, areas to improve, topic-by-topic observations, and three practical next steps."
      ].join(" ");
      const raw = await askModel(env, instructions, JSON.stringify(safeAnswers), 900);
      if (!raw.trim()) return json({ error: "The AI did not return an assessment." }, 502);
      return json({ assessment: raw.slice(0, 12000) });
    } catch (error) {
      return json({ error: error && error.message ? error.message : "The AI service is temporarily unavailable." }, 500);
    }
  }
};
