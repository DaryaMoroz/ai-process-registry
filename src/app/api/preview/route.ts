import { previewEnabled } from "@/v2/preview/contract";
import { ApplicationError, safeError } from "@/server/errors";
import { checkedId, correctScreening, object, readOpportunity, readScreenedOpportunity, readWorkspace, recalculate } from "@/server/preview/service";
import { loopbackOrigin } from "@/server/preview/origin";
import { hypothesisOperation } from "@/server/preview/hypotheses";
import { configuredHypothesisProvider, generateHypotheses } from "@/server/preview/hypothesis-generation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const origin = loopbackOrigin(request);
  if (!previewEnabled() || !origin) return json({ error: { message: "Preview недоступен." } }, 404);
  try {
    if (request.headers.get("origin") !== origin || !request.headers.get("content-type")?.startsWith("application/json")) {
      throw new ApplicationError("ORIGIN_NOT_ALLOWED", "Допустим запрос из локального приложения.", 403);
    }
    const body = await request.text();
    if (body.length > 262144) throw new ApplicationError("PREVIEW_INPUT_TOO_LARGE", "Запрос слишком велик.", 413);
    const data = object(JSON.parse(body));
    switch (data.operation) {
      case "GenerateHypotheses": {
        const opportunity = readOpportunity(checkedId(data.processId));
        const approved = new Set((process.env.REGISTRY_HYP_APPROVED_PATTERNS ?? "").split(",").map(id => id.trim()));
        return json(await generateHypotheses(opportunity.process, approved, configuredHypothesisProvider));
      }
      case "ReadHypotheses":
      case "CreateHypothesis":
      case "ReadHypothesis":
      case "DefineScope":
      case "AddFeasibilityFact":
      case "ConfirmFeasibilityFact":
      case "CalculateFeasibility": return json(await hypothesisOperation(checkedId(data.processId), data));
      case "ReadWorkspace": return json(await readWorkspace(checkedId(data.registryVersionId)));
      case "ReadOpportunity": return json(await readScreenedOpportunity(checkedId(data.processId), data.snapshot === undefined ? undefined : checkedId(data.snapshot)));
      case "CorrectScreening":
        if (body.length > 8192) throw new ApplicationError("PREVIEW_INPUT_TOO_LARGE", "Запрос слишком велик.", 413);
        return json(await correctScreening(checkedId(data.processId), data));
      case "Calculate":
      case "SetBaseline":
      case "AddFact":
        if (body.length > 8192) throw new ApplicationError("PREVIEW_INPUT_TOO_LARGE", "Запрос слишком велик.", 413);
        return json(await recalculate(checkedId(data.processId), data));
      default: throw new ApplicationError("UNKNOWN_OPERATION", "Операция не поддерживается.");
    }
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: { message: "Некорректный формат запроса." } }, 400);
    const failure = safeError(error);
    if (failure.status >= 500) console.error(error);
    return json({ error: { code: failure.code, message: failure.message } }, failure.status);
  }
}
