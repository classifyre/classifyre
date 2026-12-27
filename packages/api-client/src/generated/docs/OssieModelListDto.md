
# OssieModelListDto


## Properties

Name | Type
------------ | -------------
`models` | [Array&lt;OssieModelSummaryDto&gt;](OssieModelSummaryDto.md)
`nextPageToken` | string

## Example

```typescript
import type { OssieModelListDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "models": null,
  "nextPageToken": null,
} satisfies OssieModelListDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as OssieModelListDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


