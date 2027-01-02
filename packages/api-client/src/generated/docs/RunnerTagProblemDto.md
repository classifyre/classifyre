
# RunnerTagProblemDto


## Properties

Name | Type
------------ | -------------
`reason` | string
`tag` | string
`count` | number
`names` | Array&lt;string&gt;
`got` | Array&lt;string&gt;
`needs` | string
`hint` | string
`text` | string

## Example

```typescript
import type { RunnerTagProblemDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "reason": null,
  "tag": null,
  "count": null,
  "names": null,
  "got": null,
  "needs": null,
  "hint": null,
  "text": null,
} satisfies RunnerTagProblemDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as RunnerTagProblemDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


