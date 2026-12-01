import type { PagesEnv } from "./admin/api/[[path]].js";
import { forwardToWorker } from "./admin/api/[[path]].js";

export const onRequestGet: PagesFunction<PagesEnv> = async (context) => {
  return forwardToWorker(context.request, context.env);
};
