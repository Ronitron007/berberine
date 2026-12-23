import { clientLibrary } from '../../packages/client/tsdown.client.ts'

export default clientLibrary(import.meta.dirname, ['lib/types/index.js', 'lib/types/testrun-child.js', 'lib/types/page-build-child.js', 'lib/types/output-child.js', 'lib/types/adapter.js'])
