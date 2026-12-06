module.exports = function health(ctx, next) {
  if (ctx.path === '/health' && (ctx.method === 'GET' || ctx.method === 'HEAD')) {
    ctx.set('Cache-Control', 'no-store');
    ctx.body = String(Date.now());
    return;
  }
  return next();
};
