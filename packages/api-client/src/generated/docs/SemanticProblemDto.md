
# SemanticProblemDto


## Properties

Name | Type
------------ | -------------
`code` | [SemanticProblemCode](SemanticProblemCode.md)
`message` | string
`metricId` | string
`linkId` | string
`portId` | string
`column` | string
`detail` | string

## Example

```typescript
import type { SemanticProblemDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "code": null,
  "message": null,
  "metricId": null,
  "linkId": null,
  "portId": null,
  "column": null,
  "detail": null,
} satisfies SemanticProblemDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SemanticProblemDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


