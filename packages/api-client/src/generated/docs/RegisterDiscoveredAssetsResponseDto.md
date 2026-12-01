
# RegisterDiscoveredAssetsResponseDto


## Properties

Name | Type
------------ | -------------
`registered` | number
`cache` | [Array&lt;ScanCacheEntryDto&gt;](ScanCacheEntryDto.md)
`payloadCursors` | [Array&lt;PayloadCursorEntryDto&gt;](PayloadCursorEntryDto.md)
`columnChecksums` | { [key: string]: string; }

## Example

```typescript
import type { RegisterDiscoveredAssetsResponseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "registered": null,
  "cache": null,
  "payloadCursors": null,
  "columnChecksums": null,
} satisfies RegisterDiscoveredAssetsResponseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as RegisterDiscoveredAssetsResponseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


