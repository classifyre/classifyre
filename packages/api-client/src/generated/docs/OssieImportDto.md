
# OssieImportDto


## Properties

Name | Type
------------ | -------------
`draftVersion` | number
`files` | [Array&lt;ImportedFileDto&gt;](ImportedFileDto.md)
`apply` | boolean
`existing` | string
`tables` | { [key: string]: string | null; }

## Example

```typescript
import type { OssieImportDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "draftVersion": null,
  "files": null,
  "apply": null,
  "existing": null,
  "tables": null,
} satisfies OssieImportDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as OssieImportDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


