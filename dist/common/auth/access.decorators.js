"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SkipOrgCheck = exports.ActsAs = exports.Public = exports.SKIP_ORG_CHECK = exports.ACTS_AS = exports.IS_PUBLIC = void 0;
const common_1 = require("@nestjs/common");
exports.IS_PUBLIC = 'access:public';
exports.ACTS_AS = 'access:actsAs';
exports.SKIP_ORG_CHECK = 'access:skipOrgCheck';
const Public = () => (0, common_1.SetMetadata)(exports.IS_PUBLIC, true);
exports.Public = Public;
const ActsAs = (params, opts = {}) => (0, common_1.SetMetadata)(exports.ACTS_AS, {
    params: Array.isArray(params) ? params : [params],
    any: !!opts.any,
});
exports.ActsAs = ActsAs;
const SkipOrgCheck = () => (0, common_1.SetMetadata)(exports.SKIP_ORG_CHECK, true);
exports.SkipOrgCheck = SkipOrgCheck;
//# sourceMappingURL=access.decorators.js.map