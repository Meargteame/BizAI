const { validationResult } = require('express-validator');

/**
 * Runs an array of express-validator chains, then returns a 422 with the
 * first error if any failed. Use at the end of a validation chain array:
 *
 *   router.post('/x', [ body('email').isEmail(), handleValidation ], handler)
 */
function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return next();

  const first = errors.array({ onlyFirstError: true })[0];
  return res.status(422).json({
    success: false,
    error: first.msg,
    field: first.path,
    errors: errors.array({ onlyFirstError: true }).map((e) => ({ field: e.path, message: e.msg })),
  });
}

module.exports = { handleValidation };
