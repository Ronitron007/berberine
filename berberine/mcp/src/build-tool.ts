import type { BuildOptions, BuildResult } from 'esbuild'

type Esbuild = Pick<typeof import('esbuild'), 'build' | 'stop'>
type TracedBuild = BuildOptions & { metafile: true }

export class BuildTool {
  private openBuilds = 0

  constructor(private readonly esbuild: Esbuild) {}

  async build(options: TracedBuild): Promise<BuildResult<TracedBuild>> {
    this.openBuilds += 1
    try {
      return await this.esbuild.build(options)
    } finally {
      this.openBuilds -= 1
      if (this.openBuilds === 0) await this.esbuild.stop()
    }
  }
}
