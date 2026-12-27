
# PublishDataProductVersionDto


## Properties

Name | Type
------------ | -------------
`previous` | string
`portIds` | Array&lt;string&gt;
`makeMain` | boolean
`bump` | string
`changeSummary` | string
`metrics` | string

## Example

```typescript
import type { PublishDataProductVersionDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "previous": null,
  "portIds": null,
  "makeMain": null,
  "bump": null,
  "changeSummary": null,
  "metrics": null,
} satisfies PublishDataProductVersionDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as PublishDataProductVersionDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


