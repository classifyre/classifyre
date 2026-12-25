
# UpdateDataQuerySettingsDto


## Properties

Name | Type
------------ | -------------
`maxRows` | number
`timeoutSeconds` | number
`exportMaxRows` | number
`workflowMaxRows` | number

## Example

```typescript
import type { UpdateDataQuerySettingsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "maxRows": null,
  "timeoutSeconds": null,
  "exportMaxRows": null,
  "workflowMaxRows": null,
} satisfies UpdateDataQuerySettingsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as UpdateDataQuerySettingsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


