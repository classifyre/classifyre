
# CreateCaseDto


## Properties

Name | Type
------------ | -------------
`title` | string
`description` | string
`status` | string
`severity` | string
`assignee` | string
`affected` | [Array&lt;CaseSubjectRefDto&gt;](CaseSubjectRefDto.md)
`inquiryIds` | Array&lt;string&gt;
`autoPullInquiryIds` | Array&lt;string&gt;
`removeGoneFindings` | boolean
`removeResolvedFindings` | boolean
`removeGoneAssets` | boolean

## Example

```typescript
import type { CreateCaseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "title": null,
  "description": null,
  "status": null,
  "severity": null,
  "assignee": null,
  "affected": null,
  "inquiryIds": null,
  "autoPullInquiryIds": null,
  "removeGoneFindings": null,
  "removeResolvedFindings": null,
  "removeGoneAssets": null,
} satisfies CreateCaseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CreateCaseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


