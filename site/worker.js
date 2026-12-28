// Página pública de download do APK do Caliber Horizon: só entrega os arquivos estáticos.
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
