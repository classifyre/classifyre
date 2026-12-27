
# OssieServerConfigDto


## Properties

Name | Type
------------ | -------------
`apiVersions` | Array&lt;string&gt;
`specVersions` | Array&lt;string&gt;
`mediaTypes` | Array&lt;string&gt;
`features` | Array&lt;string&gt;

## Example

```typescript
import type { OssieServerConfigDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "apiVersions": ["v1"],
  "specVersions": ["0.3.0.dev0"],
  "mediaTypes": ["application/vnd.ossie+json"],
  "features": ["models","validate"],
} satisfies OssieServerConfigDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as OssieServerConfigDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


