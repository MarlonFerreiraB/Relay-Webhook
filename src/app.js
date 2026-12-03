import fastify from "fastify";
import healthRoutes from "./routes/health.js";
import avisosRoute from "./routes/avisos.js";

export function buildApp() {
  const app = fastify({ logger: true });

  app.register(healthRoutes);
  app.register(avisosRoute)
  return app;
}
