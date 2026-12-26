
# StorageSourceDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`type` | [AssetType](AssetType.md)
`containerKind` | string
`container` | string
`keeps` | Array&lt;string&gt;
`reason` | string

## Example

```typescript
import type { StorageSourceDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "name": null,
  "type": null,
  "containerKind": null,
  "container": null,
  "keeps": null,
  "reason": null,
} satisfies StorageSourceDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as StorageSourceDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


