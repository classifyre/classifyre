
# CaseResponseDto


## Properties

Name | Type
------------ | -------------
`id` | string
`title` | string
`description` | string
`status` | string
`severity` | string
`assignee` | string
`createdBy` | string
`conclusion` | string
`evidenceCount` | number
`hypothesisCount` | number
`inquiryCount` | number
`removeGoneFindings` | boolean
`removeResolvedFindings` | boolean
`removeGoneAssets` | boolean
`escalatedCount` | number
`lastEscalatedAt` | Date
`findingCount` | number
`newMatchCount` | number
`thumbnail` | [CaseThumbnailDto](CaseThumbnailDto.md)
`automatic` | boolean
`closedAt` | Date
`closedBy` | string
`affected` | [Array&lt;CaseSubjectDto&gt;](CaseSubjectDto.md)
`createdAt` | Date
`updatedAt` | Date
`evidence` | [Array&lt;CaseEvidenceDto&gt;](CaseEvidenceDto.md)
`inquiries` | [Array&lt;CaseLinkedInquiryDto&gt;](CaseLinkedInquiryDto.md)
`findingFilters` | [Array&lt;CaseFindingFilterDto&gt;](CaseFindingFilterDto.md)
`hypothesisRules` | [Array&lt;CaseHypothesisRuleDto&gt;](CaseHypothesisRuleDto.md)
`cleanup` | [CaseCleanupResultDto](CaseCleanupResultDto.md)

## Example

```typescript
import type { CaseResponseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "title": null,
  "description": null,
  "status": null,
  "severity": null,
  "assignee": null,
  "createdBy": null,
  "conclusion": null,
  "evidenceCount": null,
  "hypothesisCount": null,
  "inquiryCount": null,
  "removeGoneFindings": null,
  "removeResolvedFindings": null,
  "removeGoneAssets": null,
  "escalatedCount": null,
  "lastEscalatedAt": null,
  "findingCount": null,
  "newMatchCount": null,
  "thumbnail": null,
  "automatic": null,
  "closedAt": null,
  "closedBy": null,
  "affected": null,
  "createdAt": null,
  "updatedAt": null,
  "evidence": null,
  "inquiries": null,
  "findingFilters": null,
  "hypothesisRules": null,
  "cleanup": null,
} satisfies CaseResponseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CaseResponseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


