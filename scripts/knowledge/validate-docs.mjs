import { docsByCategory, readDocsSnapshot } from './docs-snapshot.mjs'
import { validateDocsStructure } from './validate-docs-structure.mjs'
import { validateInterviewCode } from './validate-interview-code.mjs'
import { validateNiukeCoverage } from './validate-niuke-coverage.mjs'

try {
  const snapshot = readDocsSnapshot()
  if (!process.argv.includes('--interview-only')) {
    const errors = validateDocsStructure(snapshot)
    if (errors.length) {
      for (const error of errors) console.error(error)
      throw new Error(`结构校验失败：${errors.length} 项`)
    }
    console.log(
      `文档结构校验通过：${snapshot.folders.length} 个目录，${snapshot.documents.length} 篇文档`,
    )
  }
  const interview = docsByCategory(snapshot, 'interview')
  const coveragePassed = validateNiukeCoverage(interview)
  const syntaxPassed = validateInterviewCode(interview)
  if (!coveragePassed || !syntaxPassed) process.exitCode = 1
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
