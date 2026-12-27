
# OssieFileDto


## Properties

Name | Type
------------ | -------------
`kind` | [OssieFileKind](OssieFileKind.md)
`path` | string
`yaml` | string

## Example

```typescript
import type { OssieFileDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "path": null,
  "yaml": null,
} satisfies OssieFileDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as OssieFileDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


