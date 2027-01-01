import { applyCors, type ApiRequest, type ApiResponse } from './_cors.js';
import { getGeminiModel } from './_gemini.js';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  if (applyCors(req, res)) {
    return;
  }

  if (req.method && req.method.toUpperCase() !== 'GET') {
    res.status(405).json({ error: 'Method not allowed. Use GET.' });
    return;
  }

  res.status(200).json({
    ok: true,
    aiReady: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: getGeminiModel(),
    version: '0.5.0',
  });
}
