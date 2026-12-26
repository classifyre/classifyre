
# SourceStorageDto


## Properties

Name | Type
------------ | -------------
`workflowStorage` | boolean
`reason` | string
`workflows` | [Array&lt;StorageUserDto&gt;](StorageUserDto.md)
`sources` | [Array&lt;StorageUserDto&gt;](StorageUserDto.md)

## Example

```typescript
import type { SourceStorageDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "workflowStorage": null,
  "reason": null,
  "workflows": null,
  "sources": null,
} satisfies SourceStorageDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SourceStorageDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


