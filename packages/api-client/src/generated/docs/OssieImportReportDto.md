
# OssieImportReportDto


## Properties

Name | Type
------------ | -------------
`applied` | boolean
`tables` | [Array&lt;ImportedTableDto&gt;](ImportedTableDto.md)
`items` | [Array&lt;ImportItemDto&gt;](ImportItemDto.md)
`draft` | [SemanticsDraftDto](SemanticsDraftDto.md)

## Example

```typescript
import type { OssieImportReportDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "applied": null,
  "tables": null,
  "items": null,
  "draft": null,
} satisfies OssieImportReportDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as OssieImportReportDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


