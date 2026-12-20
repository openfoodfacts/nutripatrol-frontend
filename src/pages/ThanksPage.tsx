import { Button, Typography } from "@mui/material"
import { getSafeReturnUrl } from "../utils/url"
import StandalonePage from "./StandalonePage"
import { useAuthState } from "react-admin"
import { flavorSiteUrl, productUrl } from "../admin/tickets/flavorUrls"
import { projectSpec } from "../const/flagsConst"

/**
 * Return to the reported product on its project. Open Food Facts reports
 * and direct visits retain the existing recorded return link.
 */
const ThanksPage = ({ flavor, barcode }: { flavor?: string; barcode?: string }) => {
  const authState = useAuthState()
  const project = projectSpec(flavor)
  const returnUrl = project && project.value !== "off"
    ? (barcode ? productUrl(project.value, barcode) : flavorSiteUrl(project.value))
    : getSafeReturnUrl()

  return (
    <StandalonePage>
      <Typography variant="h3">Thanks for your feedback</Typography>
      <Typography variant="h5">
        We will review your feedback as soon as possible
      </Typography>
      <Button variant="outlined" href={returnUrl}>
        Back to {project?.label ?? "Open Food Facts"}
      </Button>
      {authState.authenticated ?
        <Button variant="contained" href={"/tickets"}>
          See my other tickets
        </Button> : null}
    </StandalonePage>
  )
}

export default ThanksPage
