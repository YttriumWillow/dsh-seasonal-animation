/**
 * Host half of dsh-seasonal-touches.
 *
 * Everything happens in the browser half (lib/client.js), so the host entry only
 * has to exist for the Loader to create it — that is what makes the client
 * module system serve the `./client` bundle.
 */

export const name = 'seasonal-touches';

export function apply(ctx, config) {
  const logger = ctx.logger ?? console;
  logger.debug?.('seasonal-touches: host entry active', { season: config?.season ?? 'auto' });
}
