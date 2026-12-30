
# CaseDependentDto


## Properties

Name | Type
------------ | -------------
`type` | string
`id` | string
`name` | string
`health` | string
`on` | [CaseSubjectRefDto](CaseSubjectRefDto.md)
`onName` | string

## Example

```typescript
import type { CaseDependentDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "type": null,
  "id": null,
  "name": null,
  "health": null,
  "on": null,
  "onName": null,
} satisfies CaseDependentDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CaseDependentDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


