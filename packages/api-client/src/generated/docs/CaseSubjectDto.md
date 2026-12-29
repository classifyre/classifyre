
# CaseSubjectDto


## Properties

Name | Type
------------ | -------------
`id` | string
`subjectType` | string
`subjectId` | string
`name` | string
`sourceType` | string
`missing` | boolean
`state` | string
`addedBy` | string
`createdAt` | Date
`signals` | [Array&lt;CaseSignalDto&gt;](CaseSignalDto.md)

## Example

```typescript
import type { CaseSubjectDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "subjectType": null,
  "subjectId": null,
  "name": null,
  "sourceType": null,
  "missing": null,
  "state": null,
  "addedBy": null,
  "createdAt": null,
  "signals": null,
} satisfies CaseSubjectDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CaseSubjectDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


