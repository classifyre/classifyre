
# OssieExportDto


## Properties

Name | Type
------------ | -------------
`version` | string
`files` | [Array&lt;OssieFileDto&gt;](OssieFileDto.md)
`leftOut` | [OssieLeftOutDto](OssieLeftOutDto.md)

## Example

```typescript
import type { OssieExportDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "version": null,
  "files": null,
  "leftOut": null,
} satisfies OssieExportDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as OssieExportDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


