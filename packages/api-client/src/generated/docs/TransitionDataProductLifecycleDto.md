
# TransitionDataProductLifecycleDto


## Properties

Name | Type
------------ | -------------
`lifecycleStatus` | string
`badge` | string
`sunsetAt` | Date
`replacementProductId` | string
`deprecationNote` | string

## Example

```typescript
import type { TransitionDataProductLifecycleDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "lifecycleStatus": null,
  "badge": null,
  "sunsetAt": null,
  "replacementProductId": null,
  "deprecationNote": null,
} satisfies TransitionDataProductLifecycleDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TransitionDataProductLifecycleDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


